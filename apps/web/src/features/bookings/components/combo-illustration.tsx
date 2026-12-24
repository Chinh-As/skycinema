export function ComboIllustration({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="var(--accent)" />
        <path d="M13 21H27L25 38H15L13 21Z" fill="var(--primary)" />
        <path
          d="M16 21L17.5 38M21 21V38"
          stroke="var(--highlight)"
          strokeWidth="1.5"
        />
        <circle
          cx="16"
          cy="18"
          r="3.5"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="20.5"
          cy="16"
          r="4"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="18.5"
          r="3"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <rect
          x="29"
          y="19"
          width="8"
          height="19"
          rx="2"
          fill="var(--highlight)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <path
          d="M33 19V13L37 11"
          stroke="var(--primary)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="var(--accent)" />
        <path d="M17 22H31L29 38H19L17 22Z" fill="var(--primary)" />
        <circle
          cx="20"
          cy="19"
          r="3.5"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="17.5"
          r="4"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="28.5"
          cy="19.5"
          r="3"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="48" height="48" rx="12" fill="var(--accent)" />
      <rect
        x="19"
        y="15"
        width="10"
        height="23"
        rx="3"
        fill="var(--highlight)"
        stroke="var(--primary)"
        strokeWidth="1.6"
      />
      <rect x="21" y="11" width="6" height="4" rx="1" fill="var(--primary)" />
      <path d="M19 25H29" stroke="var(--primary)" strokeWidth="1.5" />
    </svg>
  );
}
