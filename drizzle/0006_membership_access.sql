CREATE POLICY membership_self_read ON tenant_memberships FOR SELECT
  USING (is_active AND user_id = NULLIF(current_setting('app.auth_user_id', true), ''));
--> statement-breakpoint
CREATE POLICY subscription_master_read ON subscriptions FOR SELECT
  USING (current_setting('app.master_subscription_read', true) = 'on');
