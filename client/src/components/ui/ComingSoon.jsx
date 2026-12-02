import { EmptyState } from './States';

// Shared body of the pages whose feature has not landed yet.
export function ComingSoon({ title, children }) {
  return (
    <div className="px-4 py-6 sm:px-6">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <EmptyState title="Not available yet" className="mt-4 max-w-xl">{children}</EmptyState>
    </div>
  );
}
