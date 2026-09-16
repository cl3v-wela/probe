import { cn } from "@/lib/utils";

/** One row per script command; keep in step with parseScript in script-lang.ts. */
const COMMANDS: { form: string; meaning: string }[] = [
  { form: "goto <url>", meaning: "Open a page. go to <name> clicks a link or menu item instead." },
  { form: "click <label>", meaning: "Press a button, link, tab, or row action by its visible name." },
  { form: "fill <field> <value>", meaning: "Type into a field, or pick that option from a dropdown." },
  { form: "upload <field> <path>", meaning: "Attach a local file to an upload field. Do not click Browse — that opens a dialog the script cannot use." },
  { form: "see <field> [is <value>]", meaning: "Check the field exists, or that its value contains the text. Use equals for a whole-value match." },
  { form: "remember <field> as <name>", meaning: "Keep the field’s value; reuse it later as {name} (compared exactly). Also url / title." },
  { form: "press <key>", meaning: "Send one key to the page: Escape, Enter, Tab, Control+S." },
  { form: "wait <ms | text>", meaning: "Pause for milliseconds, or until the text is on screen." },
  { form: "pause", meaning: "Hand over to you for sign-in / OTP; press Continue when done." },
];

/** Compact reference shown under the Steps box. */
export function StepLegend({ className }: { className?: string }) {
  return (
    <details open className={cn("group text-[12px] text-muted-foreground", className)}>
      <summary className="cursor-default list-none select-none [&::-webkit-details-marker]:hidden">
        <span className="underline-offset-2 group-open:hidden hover:underline">Show step reference</span>
        <span className="hidden underline-offset-2 group-open:inline hover:underline">Hide step reference</span>
      </summary>
      <dl className="mt-1.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 border-l-2 border-[var(--rule)] pl-2.5">
        {COMMANDS.map((command) => (
          <div key={command.form} className="contents">
            <dt className="font-mono text-[11.5px] text-foreground">{command.form}</dt>
            <dd className="leading-4">{command.meaning}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 leading-4">
        Quote names with spaces: <span className="font-mono">fill &quot;Send by&quot; &quot;Selected Students&quot;</span>.
        Lines starting with # are ignored.
      </p>
    </details>
  );
}
