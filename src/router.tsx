import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { TelaCarregando } from "./components/TelaCarregando";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: TelaCarregando,
    defaultPendingMs: 150,
    defaultPendingMinMs: 500,
  });

  return router;
};
