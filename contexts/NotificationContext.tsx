import { getUnreadMessageCount } from '../services/messageService';
import React, { createContext, useContext, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { StorageService } from '../utils/storage';
import { useAuth } from './AuthContext';
import { Notification } from '../types/models';
import { NotificationToast, ToastNotification } from '../components/NotificationToast';
import { supabase } from '../lib/supabase';
import { notifySidebarRefresh } from '../utils/sidebarRefresh';

interface NotificationContextType {
  unreadCount: number;
  /** CTO-63: unread chat messages (for the Messages tab badge). */
  unreadMessageCount: number;
  refreshUnreadCount: () => Promise<void>;
  showToast: (toast: ToastNotification) => void;
  lastNotificationId: string | null;
}

const NotificationContext = createContext<NotificationContextType>({
  unreadCount: 0,
  unreadMessageCount: 0,
  refreshUnreadCount: async () => {},
  showToast: () => {},
  lastNotificationId: null,
});

export const useNotificationContext = () => useContext(NotificationContext);

export const NotificationProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [currentToast, setCurrentToast] = useState<ToastNotification | null>(null);
  const [toastQueue, setToastQueue] = useState<ToastNotification[]>([]);
  const [lastNotificationId, setLastNotificationId] = useState<string | null>(null);
  const lastSeenIdsRef = useRef<Set<string>>(new Set());
  const initialLoadRef = useRef(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevUserIdRef = useRef<string | null>(null);
  const loginGraceRef = useRef(true);

  useEffect(() => {
    if (prevUserIdRef.current && prevUserIdRef.current !== user?.id) {
      setUnreadCount(0);
      setCurrentToast(null);
      setToastQueue([]);
      setLastNotificationId(null);
      lastSeenIdsRef.current = new Set();
      initialLoadRef.current = true;
    }
    prevUserIdRef.current = user?.id || null;
  }, [user?.id]);

  const refreshUnreadCount = useCallback(async () => {
    if (!user?.id) {
      setUnreadCount(0);
      setUnreadMessageCount(0);
      return;
    }
    try {
      const count = await StorageService.getUnreadNotificationCount(user.id);
      setUnreadCount(count);
    } catch (error) {
      // silently fail
    }
    try {
      setUnreadMessageCount(await getUnreadMessageCount(user.id));
    } catch {
      // the badge just hides
    }
  }, [user?.id]);

  const enqueueToast = useCallback((toast: ToastNotification) => {
    if (loginGraceRef.current) return;
    setCurrentToast(prev => {
      if (prev === null) {
        return toast;
      }
      setToastQueue(q => [...q, toast]);
      return prev;
    });
  }, []);

  const checkForNewNotifications = useCallback(async () => {
    if (!user?.id || user.onboardingStep !== 'complete') return;
    try {
      const notifications = await StorageService.getNotifications(user.id);
      const count = notifications.filter(n => !n.isRead).length;
      setUnreadCount(count);

      if (initialLoadRef.current) {
        notifications.forEach(n => lastSeenIdsRef.current.add(n.id));
        initialLoadRef.current = false;
        return;
      }

      const blockedIds = user.blockedUsers || [];
      const newNotifications = notifications
        .filter(
          n => !lastSeenIdsRef.current.has(n.id) &&
               (!n.data?.fromUserId || !blockedIds.includes(n.data.fromUserId))
        )
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      if (newNotifications.length > 0) {
        newNotifications.forEach(n => lastSeenIdsRef.current.add(n.id));
        setLastNotificationId(newNotifications[newNotifications.length - 1].id);

        for (const notif of newNotifications) {
          enqueueToast({
            id: notif.id,
            title: notif.title,
            body: notif.body,
            type: notif.type,
          });
        }
      }
    } catch (error) {
      // silently fail
    }
  }, [user?.id, user?.onboardingStep, user?.blockedUsers, enqueueToast]);

  const showToast = useCallback((toast: ToastNotification) => {
    enqueueToast(toast);
  }, [enqueueToast]);

  const handleDismissToast = useCallback(() => {
    setCurrentToast(null);
    setTimeout(() => {
      setToastQueue(prev => {
        if (prev.length > 0) {
          const [next, ...rest] = prev;
          setCurrentToast(next);
          return rest;
        }
        return prev;
      });
    }, 300);
  }, []);

  useEffect(() => {
    if (!user?.id || user.onboardingStep !== 'complete') {
      setUnreadCount(0);
      return;
    }

    initialLoadRef.current = true;
    loginGraceRef.current = true;
    lastSeenIdsRef.current = new Set();

    const graceTimer = setTimeout(() => {
      loginGraceRef.current = false;
      checkForNewNotifications();
    }, 3000);

    let sidebarTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSidebarRefresh = () => {
      if (sidebarTimer) return;
      sidebarTimer = setTimeout(() => {
        sidebarTimer = null;
        notifySidebarRefresh();
      }, 500);
    };

    const channel = supabase
      .channel(`notification-count-${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        checkForNewNotifications();
      })
      // Pass13 Bug #3: keep host & renter sidebar "Unread messages" live while staying on pages like /WebApplications.
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
      }, (payload: any) => {
        if (payload?.new?.sender_id !== user.id) scheduleSidebarRefresh();
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
      }, () => {
        scheduleSidebarRefresh();
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'group_messages',
      }, (payload: any) => {
        if (payload?.new?.sender_id !== user.id) scheduleSidebarRefresh();
      })
      .subscribe();

    const appStateSubscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        checkForNewNotifications();
      }
    });

    return () => {
      clearTimeout(graceTimer);
      if (sidebarTimer) clearTimeout(sidebarTimer);
      if (intervalRef.current) clearInterval(intervalRef.current);
      supabase.removeChannel(channel);
      appStateSubscription.remove();
    };
  }, [user?.id, user?.onboardingStep]);

  return (
    <NotificationContext.Provider value={useMemo(() => ({ unreadCount, unreadMessageCount, refreshUnreadCount, showToast, lastNotificationId }), [unreadCount, unreadMessageCount, refreshUnreadCount, showToast, lastNotificationId])}>
      {children}
      <NotificationToast notification={currentToast} onDismiss={handleDismissToast} />
    </NotificationContext.Provider>
  );
};
