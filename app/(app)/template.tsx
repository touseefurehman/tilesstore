/** Re-mounts on every navigation, so each new page plays the fold-in animation. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-fold">{children}</div>;
}
