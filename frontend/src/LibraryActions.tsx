import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useApp } from "./lib";
import { queryKeys } from "./queryKeys";
import { invalidateResources } from "./queryInvalidation";
import { useTranslation } from "react-i18next";

type Action = {
  external_id: number;
  name: string;
  desired: number;
  followed: number;
  status: string;
  revision: number;
  error: string;
};
export type Candidate = { show: { id: number; name: string }; followed: boolean };
const Context = createContext<{
  followed: (r: Candidate) => boolean;
  toggle: (r: Candidate) => void;
  pending: number;
}>({} as any);
export const useLibraryActions = () => useContext(Context);

export function LibraryActionsProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const [optimistic, setOptimistic] = useState<Record<number, boolean>>({});
  const desired = useRef<Record<number, boolean>>({});
  const chains = useRef(new Map<number, Promise<void>>());
  const seen = useRef(new Set<string>());
  const actions = useQuery<Action[]>({
    queryKey: queryKeys.showActions(boot.profile?.id),
    queryFn: ({ signal }) =>
      api("/show-actions", "GET", undefined, signal),
    enabled: !!boot.profile && !boot.restricted,
  });
  const { follows, pending } = useMemo(() => {
    const follows = new Map<number, boolean>();
    let pending = 0;
    for (const action of actions.data ?? []) {
      const queued = action.status === "queued" || action.status === "running";
      if (queued) pending++;
      follows.set(action.external_id, queued ? !!action.desired : !!action.followed);
    }
    return { follows, pending };
  }, [actions.data]);

  function submit(r: Candidate, follow: boolean) {
    const id = r.show.id;
    desired.current[id] = follow;
    setOptimistic((old) => ({ ...old, [id]: follow }));
    const next: Promise<void> = (chains.current.get(id) || Promise.resolve()).then(
      async () => {
        try {
          await api("/show-actions", "POST", {
            tvmaze_id: id,
            name: r.show.name,
            follow,
          });
          await invalidateResources(cache, ["show-actions"]);
        } catch (e) {
          notify((e as Error).message, true, () => submit(r, follow));
        } finally {
          if (chains.current.get(id) === next) {
            delete desired.current[id];
            setOptimistic((old) => {
              const copy = { ...old };
              delete copy[id];
              return copy;
            });
            chains.current.delete(id);
          }
        }
      },
    );
    chains.current.set(id, next);
  }
  useEffect(() => {
    const failures = new Set<string>();
    for (const action of actions.data ?? []) {
      if (action.status !== "failed") continue;
      const token = `${boot.profile?.id}:${action.external_id}:${action.revision}`;
      failures.add(token);
      if (!seen.current.has(token)) {
        notify(action.error || t("library.updateFailed", { name: action.name }), true, () =>
          submit(
            {
              show: { id: action.external_id, name: action.name },
              followed: !!action.followed,
            },
            !!action.desired,
          ),
        );
      }
    }
    seen.current = failures;
  }, [actions.data, boot.profile?.id]);

  function followed(r: Candidate) {
    return optimistic[r.show.id] ?? follows.get(r.show.id) ?? r.followed;
  }
  return (
    <Context.Provider
      value={{
        followed,
        toggle: (r) => submit(r, !(desired.current[r.show.id] ?? followed(r))),
        pending,
      }}
    >
      {children}
    </Context.Provider>
  );
}
