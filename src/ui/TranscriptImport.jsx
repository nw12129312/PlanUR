import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Button } from './bits.jsx';
import { parseTranscript, countImported } from '../engine/transcript.js';
import { STATUS_LABEL } from '../engine/grades.js';

const KIND_NAME = { ap: 'AP', ib: 'IB', transfer: 'Transfer' };

// Two steps: give us the transcript (PDF or pasted text), then check what was
// read before it goes on the plan. The file is read in this tab only.
export function TranscriptImport({ data, plan, onApply, onClose }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [replace, setReplace] = useState(true);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const read = (raw) => {
    const result = parseTranscript(raw, data);
    if (!countImported(result) && !result.unmatched.length) {
      setError('No UR courses were found in that text. Check that it is your unofficial transcript, or paste the text instead.');
      return;
    }
    setError(null);
    setParsed(result);
  };

  const readFile = async (file) => {
    if (!file) return;
    setError(null);
    setFileName(file.name);
    setReading(true);
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      let raw;
      if (isPdf) {
        const { pdfToText } = await import('./transcriptPdf.js');
        raw = await pdfToText(file);
      } else {
        raw = await file.text();
      }
      if (!raw.trim()) {
        setError('That PDF has no text to read. It may be a scan; copy the transcript text from Workday and paste it instead.');
        return;
      }
      read(raw);
    } catch (e) {
      setError(`Couldn't read that file (${e?.message || 'unknown error'}). Try pasting the text instead.`);
    } finally {
      setReading(false);
    }
  };

  const total = parsed ? countImported(parsed) : 0;
  const placedLabels = useMemo(() => new Set(plan.semesters.map((s) => s.label)), [plan.semesters]);
  const firstTerm = parsed?.terms.find((t) => t.term !== 'summer');
  const willMove = firstTerm && plan.semesters.find((s) => s.term !== 'summer')?.label !== firstTerm.label;
  const plannedInCovered = parsed ? plan.semesters
    .filter((s) => parsed.terms.some((t) => t.label === s.label))
    .flatMap((s) => s.courseIds)
    .filter((cid) => !['completed', 'in_progress'].includes(plan.courseMeta?.[cid]?.status))
    .filter((cid) => !parsed.terms.some((t) => t.courses.some((c) => c.courseId === cid))) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog" aria-modal="true" aria-labelledby="transcript-title" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-lg bg-surface shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 pt-5">
          <h2 id="transcript-title" className="display text-xl text-ink">Import your transcript</h2>
          <p className="mt-1 text-sm leading-snug text-ink-2">
            {parsed
              ? 'Check what was read. Courses go on your plan as completed or in progress, with their grades.'
              : 'Add the courses you have already taken from your Workday unofficial transcript. Auto-generate can then plan the rest.'}
          </p>
        </div>

        {!parsed ? (
          <div className="space-y-3 overflow-y-auto px-6 py-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); readFile(e.dataTransfer.files?.[0]); }}
              className={`rounded-lg px-4 py-5 text-center transition-colors ${dragging ? 'bg-accent-soft' : 'bg-ground'}`}
            >
              <input ref={fileRef} type="file" accept="application/pdf,.pdf,.txt,text/plain" className="sr-only"
                onChange={(e) => readFile(e.target.files?.[0])} aria-label="Transcript file" />
              <Button kind="primary" disabled={reading} onClick={() => fileRef.current?.click()}>
                <Icon name="document" size="sm" /> {reading ? 'Reading…' : 'Choose transcript PDF'}
              </Button>
              <p className="mt-2 text-xs text-ink-3">
                {fileName && !error ? fileName : 'or drop it here'}
              </p>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-2">Or paste the transcript text</span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                placeholder={'Fall 2025\nCSC 171  The Science of Programming  4.000  4.000  A  16.000'}
                className="input-flat w-full rounded-md border border-line px-2.5 py-2 text-[13px] text-ink placeholder:text-ink-3 hover:border-ink-3 focus:border-accent"
              />
            </label>

            {error && <p className="text-sm text-bad" role="alert">{error}</p>}

            <p className="text-xs leading-snug text-ink-3">
              In Workday, open your unofficial transcript from the Academics app and save it as a PDF.
              It's read in this browser tab and never uploaded or stored. Only the courses you add are saved with your plan.
            </p>
          </div>
        ) : (
          <div className="overflow-y-auto px-6 py-4">
            <p className="text-sm text-ink">
              Found <span className="font-semibold">{total} {total === 1 ? 'course' : 'courses'}</span>
              {parsed.terms.length > 0 && <> across {parsed.terms.length} {parsed.terms.length === 1 ? 'term' : 'terms'}</>}
              {parsed.credit.length > 0 && <>, including {parsed.credit.length} AP or transfer {parsed.credit.length === 1 ? 'credit' : 'credits'}</>}.
            </p>
            {willMove && (
              <p className="mt-1 text-xs text-ink-2">Your plan will start in {firstTerm.label} to match your transcript.</p>
            )}

            <div className="mt-3 space-y-3">
              {parsed.credit.length > 0 && (
                <TermBlock title="AP and transfer credit">
                  {parsed.credit.map((c) => (
                    <Row key={c.courseId} id={c.courseId} title={data.courses[c.courseId]?.title || c.title} right={KIND_NAME[c.kind]} />
                  ))}
                </TermBlock>
              )}
              {parsed.terms.map((t) => (
                <TermBlock key={t.label} title={t.label} note={placedLabels.has(t.label) ? null : 'New semester'}>
                  {t.courses.map((c) => (
                    <Row key={c.courseId} id={c.courseId} title={data.courses[c.courseId]?.title || c.title}
                      right={c.grade || (c.status === 'in_progress' ? STATUS_LABEL.in_progress : 'No grade read')}
                      muted={!c.grade} />
                  ))}
                </TermBlock>
              ))}
            </div>

            {(parsed.unmatched.length > 0 || parsed.skipped.length > 0 || parsed.repeats.length > 0) && (
              <div className="mt-4 space-y-1 text-xs leading-snug text-ink-2">
                {parsed.unmatched.length > 0 && (
                  <p>
                    <span className="font-semibold text-ink">Not in the UR catalog, so not added: </span>
                    {parsed.unmatched.map((u) => `${u.code} (${u.label})`).join(', ')}.
                    You can add an equivalent course by hand.
                  </p>
                )}
                {parsed.skipped.length > 0 && (
                  <p>
                    <span className="font-semibold text-ink">Skipped: </span>
                    {parsed.skipped.map((s) => `${s.courseId}, ${s.reason.toLowerCase()} ${s.label}`).join('; ')}.
                  </p>
                )}
                {parsed.repeats.length > 0 && (
                  <p>
                    <span className="font-semibold text-ink">Taken more than once: </span>
                    {parsed.repeats.join(', ')}. The latest attempt is used.
                  </p>
                )}
              </div>
            )}

            {plannedInCovered.length > 0 && (
              <label className="mt-4 flex items-start gap-2 text-sm text-ink">
                <input type="checkbox" className="mt-0.5" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>
                  Remove the {plannedInCovered.length} planned {plannedInCovered.length === 1 ? 'course' : 'courses'} in these
                  terms that {plannedInCovered.length === 1 ? 'isn\'t' : 'aren\'t'} on your transcript
                  <span className="block text-xs text-ink-3">{plannedInCovered.join(', ')}</span>
                </span>
              </label>
            )}

            <p className="mt-4 text-xs leading-snug text-ink-3">
              Grades come from your unofficial transcript and stay unofficial here. Check them against Workday.
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 px-6 pb-5 pt-2">
          {parsed ? (
            <>
              <Button onClick={() => setParsed(null)}>Back</Button>
              <Button kind="primary" disabled={!total} onClick={() => onApply(parsed, { replace })}>
                Add {total} {total === 1 ? 'course' : 'courses'} to plan
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onClose}>Cancel</Button>
              <Button kind="primary" disabled={!text.trim() || reading} onClick={() => read(text)}>Read text</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TermBlock({ title, note, children }) {
  return (
    <section>
      <h3 className="mb-1 flex items-baseline gap-2 text-[13px] font-semibold text-ink">
        {title}
        {note && <span className="text-xs font-normal text-ink-3">{note}</span>}
      </h3>
      <ul className="rounded-lg bg-ground px-3 py-1.5">{children}</ul>
    </section>
  );
}

function Row({ id, title, right, muted }) {
  return (
    <li className="flex items-baseline gap-3 py-0.5 text-[13px]">
      <span className="w-20 shrink-0 font-semibold text-ink">{id}</span>
      <span className="min-w-0 flex-1 truncate text-ink-2">{title}</span>
      <span className={`tnum shrink-0 ${muted ? 'text-ink-3' : 'font-semibold text-ink'}`}>{right}</span>
    </li>
  );
}
