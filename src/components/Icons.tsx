const icon = (path: React.ReactNode, size = 20) => (
  <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {path}
  </svg>
)

export const SearchIcon = () => icon(<><circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 4 4" /></>)
export const CheckIcon = ({ size }: { size?: number }) => icon(<path d="m4 10.5 4 4 8-9" />, size)
export const CrossIcon = ({ size }: { size?: number }) => icon(<path d="m5 5 10 10M15 5 5 15" />, size)
export const ArrowIcon = () => icon(<path d="M4 10h12m-5-5 5 5-5 5" />, 18)
