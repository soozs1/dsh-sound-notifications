import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import { type NotificationsTabFace } from './tab-controller';
/** Props the renderer binds for the notifications card. */
export type NotificationsCardProps = PropsRuntime<'plugins.bundle.config'> & PropsLocale<'dsh.notifications'> & InjectFace<NotificationsTabFace>;
/**
 * Render the notifications card.
 * @param props - locale copy, runtime share, and the injected controller + scope hook.
 * @returns the card, or nothing until the settings section is ready and the page view asks for it.
 */
export declare function NotificationsCard(props: NotificationsCardProps): import("react").JSX.Element | null;
//# sourceMappingURL=NotificationsCard.d.ts.map