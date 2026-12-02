/** Databricks Genie glyph used by the built-in assistant launcher. */
export function GenieLauncherIcon({ className = "size-6 shrink-0" }: { className?: string }) {
  return (
    <svg
      data-mastra-assistant-genie-glyph
      data-mastra-assistant-genie-lamp
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path
        fill="currentColor"
        d="M0 9V8.256C0 7.286.786 6.5 1.756 6.5h1.1c.372 0 .712.21.878.543l.595 1.188a4.105 4.105 0 0 0 7.342 0l.595-1.188a.981.981 0 0 1 .878-.543H16V8h-2.536l-.451.902a5.605 5.605 0 0 1-10.026 0L2.537 8h-.781a.256.256 0 0 0-.256.256V9a.5.5 0 0 0 .5.5V11a2 2 0 0 1-2-2Zm10.5 4v1.5h-5V13h5ZM8 2a.75.75 0 0 1 .74.621l.226 1.303a.75.75 0 0 0 .61.61l1.303.227a.75.75 0 0 1 0 1.478l-1.303.227a.75.75 0 0 0-.61.61L8.739 8.38a.75.75 0 0 1-1.478 0l-.227-1.303a.75.75 0 0 0-.61-.61L5.12 6.239a.75.75 0 0 1 0-1.478l1.303-.227a.75.75 0 0 0 .61-.61l.227-1.303A.75.75 0 0 1 8 2Z"
      />
    </svg>
  );
}
