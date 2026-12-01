const chapters = [
  "A new beginning",
  "The next chapter",
  "In the making",
  "Ready for the world",
];

export function TaskArtwork({ id }: { id: string }) {
  const hash = [...id].reduce(
    (value, character) => (value * 31 + character.charCodeAt(0)) >>> 0,
    7,
  );
  const variant = hash % chapters.length;
  return (
    <div className={`task-artwork artwork-${variant}`} aria-hidden="true">
      <svg
        className="artwork-scene"
        viewBox="0 0 480 200"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        <path
          className="scene-ground"
          d="M0 178 74 164 162 177 250 147 362 161 480 140V200H0Z"
        />
        <path
          className="scene-window"
          d="M302 177V82a52 52 0 0 1 104 0v95h-12V82a40 40 0 0 0-80 0v95Z"
        />
        <path
          className="scene-architecture"
          d="M340 200V96h5V200ZM375 200V96h4V200ZM300 115h110v4H300Z"
        />
        <ellipse className="scene-halo" cx="357" cy="88" rx="37" ry="45" />
        <path
          className="scene-figure"
          d="M335 200q-7-24 5-60 5-14 16-13 14 1 19 17l14 56ZM344 111q0-18 13-18t13 18q0 17-13 17t-13-17Z"
        />
        <path
          className="scene-foreground"
          d="m439 200-25-104 4-1 28 105ZM450 200l20-150 5 1-18 149Z"
        />
      </svg>
      <span className="artwork-grain" />
      <span className="artwork-title">{chapters[variant]}</span>
      <span className="artwork-signature">
        hoichoi <span>work</span>
      </span>
    </div>
  );
}
