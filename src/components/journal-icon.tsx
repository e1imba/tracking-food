const paths = {
  meals: "M5 3v6m3-6v6M2 3v6a3 3 0 0 0 6 0M5 12v9M18 3c-3 2-4 6-4 10h4m0-10v18",
  symptoms: "M2 12h5l3-8 4 16 3-8h5",
  foods: "M12 21V10m0 5C5 15 3 11 3 6c6 0 9 3 9 9Zm0-3c0-5 3-8 9-8 0 5-3 8-9 8Z",
  diet: "M8 4H5v17h14V4h-3M9 3h6v4H9zM8 12h8m-8 4h8",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  add: "M12 5v14M5 12h14",
  sparkle: "M10 2c0 5-3 8-8 8 5 0 8 3 8 8 0-5 3-8 8-8-5 0-8-3-8-8ZM18 15v6m-3-3h6M20 2v4m-2-2h4",
  back: "m14 6-6 6 6 6",
  next: "m10 6 6 6-6 6",
} as const;

export function JournalIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
