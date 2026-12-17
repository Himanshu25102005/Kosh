import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getBalanceHidden, setBalanceHidden } from "@/services/preferences";
import { haptics } from "@/services/haptics";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type BalanceVisibilityContextValue = {
  hidden: boolean;
  ready: boolean;
  toggleHidden: () => void;
  setHidden: (next: boolean) => void;
};

const BalanceVisibilityContext = createContext<BalanceVisibilityContextValue>({
  hidden: false,
  ready: false,
  toggleHidden: () => undefined,
  setHidden: () => undefined,
});

export function BalanceVisibilityProvider({ children }: { children: ReactNode }) {
  const [hidden, setHiddenState] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void getBalanceHidden().then((persisted) => {
      if (!active) return;
      setHiddenState(persisted);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const syncPrivacySideEffects = useCallback(() => {
    void refreshFinanceWidget();
    void import("@/repositories/recurringRepository")
      .then(async ({ listRecurringPayments }) => {
        const { reconcileRecurringReminders } = await import("@/services/recurringReminders");
        await reconcileRecurringReminders(await listRecurringPayments(true));
      })
      .catch(() => undefined);
  }, []);

  const setHidden = useCallback(
    (next: boolean) => {
      setHiddenState(next);
      void setBalanceHidden(next).then(syncPrivacySideEffects);
    },
    [syncPrivacySideEffects],
  );

  const toggleHidden = useCallback(() => {
    haptics.selection();
    setHiddenState((prev) => {
      const next = !prev;
      void setBalanceHidden(next).then(syncPrivacySideEffects);
      return next;
    });
  }, [syncPrivacySideEffects]);

  return (
    <BalanceVisibilityContext.Provider value={{ hidden, ready, toggleHidden, setHidden }}>
      {children}
    </BalanceVisibilityContext.Provider>
  );
}

export function useBalanceVisibility() {
  return useContext(BalanceVisibilityContext);
}

