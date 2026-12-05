// Simple line icons for flow steps, so a step can be recognised without reading. Decorative: always next to words.
const P: Record<string, string> = {
  mail: "M4 6h16v12H4z M4 7l8 6 8-6",
  sort: "M4 6h16 M7 12h10 M10 18h4",
  calendar: "M4 5h16v15H4z M4 10h16 M9 3v4 M15 3v4",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1 M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  person: "M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M4 21c1-4 4-6 8-6s7 2 8 6",
  pen: "M5 19l2-6L17 3l4 4-10 10z M5 19l4-2",
  check: "M5 12l5 5L20 7",
  auto: "M4 12a8 8 0 0 1 14-5 M20 12a8 8 0 0 1-14 5 M18 3v4h-4 M6 21v-4h4",
  send: "M4 12l16-8-6 16-3-7z",
  star: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z",
  quote: "M6 3h9l4 4v14H6z M14 3v5h5 M9 13h7 M9 17h5",
  clock: "M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z M12 7v5l3 2",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  off: "M5 5l14 14 M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z",
  phone: "M8 3h8v18H8z M11 18h2",
  list: "M4 7h16 M4 12h16 M4 17h10",
  play: "M7 4l13 8-13 8z",
  home: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2 M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
  flow: "M6 3a3 3 0 1 1 0 6a3 3 0 1 1 0-6z M18 15a3 3 0 1 1 0 6a3 3 0 1 1 0-6z M6 9v3a3 3 0 0 0 3 3h6",
  people: "M9 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M2 21a7 7 0 0 1 14 0 M17 4a4 4 0 0 1 0 8 M22 21a6 6 0 0 0-4-5.7",
  gear: "M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6z M12 2v3 M12 19v3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M2 12h3 M19 12h3 M4.9 19.1L7 17 M17 7l2.1-2.1",
  briefcase: "M3 7h18v14H3z M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z M9 4v14 M15 6v14",
  bot: "M4 8h16v12H4z M12 4v4 M9 13h.01 M15 13h.01 M9 17h6",
  chevron: "M9 6l6 6-6 6",
  back: "M15 5l-7 7 7 7",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  alert: "M12 3l9 16H3z M12 10v4 M12 17h.01",
  search: "M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14z M20 20l-4-4",
  key: "M7.5 11a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z M10.7 12.3L20 3 M17 6l3 3 M14 9l2 2",
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[name].split(" M").map((d, i) => <path key={i} d={(i ? "M" : "") + d} />)}
    </svg>
  );
}
