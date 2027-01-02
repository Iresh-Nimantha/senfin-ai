export type NotificationKind = 'security' | 'system' | 'onboarding' | 'staff' | 'status';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  timestampLabel: string;
  read: boolean;
  archived?: boolean;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  actionLabel?: string;
  isPreviewSample: boolean;
}
