import type { Context as ClientContext } from '@deepseek-ai/cordis';
/**
 * Required services (cordis fiber inject). Only services that every Web
 * profile carrying a configuration form has are required; the status table
 * (`uiSession:sessionStatus`) and the job service (`jobs`) are attached
 * optionally below so the plugin still loads — and still plays pending and
 * completion sounds — when a deployment omits one of them.
 */
export declare const inject: string[];
/**
 * Mount the notification engine and the settings tab.
 * @param ctx - the browser plugin context.
 */
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map