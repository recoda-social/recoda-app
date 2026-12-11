import type { QueryClient } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { AuthProvider } from "#/auth/AuthProvider";
import { prefetchMe } from "#/lib/route-prefetch";
import { PreviewPlayerProvider } from "#/songs/preview-player";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: ({ context }) => {
    void prefetchMe(context.queryClient);
  },
  component: RootComponent,
});

function RootComponent() {
  return (
    <PreviewPlayerProvider>
      <AuthProvider>
        <Outlet />
        <TanStackDevtools
          config={{
            position: "bottom-right",
          }}
          plugins={[
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
      </AuthProvider>
    </PreviewPlayerProvider>
  );
}
