import type { ReactNode } from 'react';

/** Content width of the customer steps (the landing page sections set their own). */
export function PageContainer({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-20 sm:px-8">{children}</div>;
}
