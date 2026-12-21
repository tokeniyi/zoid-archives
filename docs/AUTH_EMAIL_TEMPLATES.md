# Supabase Auth email templates

## Chosen strategy

Use dedicated, branded Supabase Auth templates for **signup email confirmation** and **password recovery**. Keep Supabase Auth responsible for sending the messages and validating their one-time links; the frontend remains responsible for handling the configured redirect route and completing the corresponding Auth client flow.

The repository configures these templates for the local Supabase stack. The same HTML files are the source of truth when an authorized operator configures the hosted project's templates in the Supabase Dashboard. A local config entry does not deploy or prove hosted configuration.

## Template files and variables

| Auth flow | Subject | File | Supabase link variable |
|---|---|---|---|
| Signup confirmation | Confirm your ZOID Archives account | `supabase/templates/confirmation.html` | `{{ .ConfirmationURL }}` |
| Password recovery | Reset your ZOID Archives password | `supabase/templates/recovery.html` | `{{ .ConfirmationURL }}` |

Both templates use Supabase's generated `ConfirmationURL` rather than constructing an Auth verification URL or embedding a token. This preserves Supabase's verification and redirect handling. Do not replace it with a hard-coded frontend URL. The invite and password-changed notification templates remain separate and unchanged.

## Local configuration

`supabase/config.jsonc` maps the `confirmation` and `recovery` template types to the files above. Local email is captured by the Supabase local SMTP testing service; it is not delivered to real inboxes.

To verify locally:

1. Start or restart the local Supabase stack after changing the config so the Auth service loads the template paths.
2. Create a test account through the frontend signup flow with email confirmation enabled.
3. Open the captured confirmation message in the local email testing inbox and confirm the rendered message uses the confirmation template.
4. Follow its button or fallback URL. Verify that Supabase completes confirmation and redirects to the exact frontend callback supplied by the signup flow.
5. Request password recovery through the frontend. Open the captured recovery message and verify that it uses the recovery template.
6. Follow its button or fallback URL. Verify that the frontend receives the recovery session on its configured callback, permits the password update, and returns the user to the expected post-reset route.
7. Check that expired/used links are rejected by Supabase and that neither flow redirects to an unapproved origin.

The backend's Jest suite does not exercise Supabase Auth email delivery or browser redirects. These flow checks require a running local Supabase stack and the frontend.

## Hosted project configuration

An authorized project operator must configure the hosted project separately:

1. Open the hosted Supabase project's **Authentication → Email Templates** settings.
2. Set the **Confirm signup** template subject to `Confirm your ZOID Archives account` and use the contents of `supabase/templates/confirmation.html`.
3. Set the **Reset password** template subject to `Reset your ZOID Archives password` and use the contents of `supabase/templates/recovery.html`.
4. Confirm email confirmation is enabled if signup verification is the approved production policy.
5. Verify the hosted Site URL and exact Additional Redirect URLs against the deployed frontend's signup and recovery callback routes.
6. Verify production SMTP delivery and sender/domain authentication independently.
7. Send test signup-confirmation and recovery messages and complete both flows against the production frontend before release.

**Hosted configuration status:** this repository change does not inspect or modify the hosted Supabase dashboard. It makes no claim that the hosted templates, confirmation policy, redirect allow-list, SMTP settings or frontend callback routes have been configured or verified. Record the operator, date and observed non-secret settings in the deployment record after verification.

## Scope boundaries

- Supabase Auth continues to own credentials, email delivery and token verification.
- No backend endpoint, database migration, environment variable or dependency is required.
- The existing `invite.html` and `password_changed_notification.html` files are retained unchanged.
- Magic-link, email-change and other notification templates are not part of this issue.
