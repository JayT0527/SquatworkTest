type SquatworksLogoProps = {
  className?: string;
};

export const SquatworksLogo = ({ className = "" }: SquatworksLogoProps) => (
  <div
    aria-hidden
    className={`flex h-10 w-10 items-center justify-center rounded-md bg-teal-300 text-neutral-950 ${className}`}
  >
    <svg className="h-7 w-7" fill="none" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M43 8C34.5 18 26.1 29.4 18 42C27.2 40.4 37.8 38.5 47 39C43.5 45.2 38 51 35 59"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4.8"
      />
      {[
        [43, 8],
        [18, 42],
        [47, 39],
        [35, 59],
      ].map(([cx, cy]) => (
        <circle cx={cx} cy={cy} fill="#5eead4" key={`${cx}-${cy}`} r="3.4" stroke="currentColor" strokeWidth="3" />
      ))}
    </svg>
  </div>
);
