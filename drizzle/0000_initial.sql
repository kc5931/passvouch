CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `account_provider_account_idx` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `chain_sync_cursors` (
	`chain_id` integer NOT NULL,
	`escrow_address` text NOT NULL,
	`last_processed_block` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`chain_id`, `escrow_address`)
);
--> statement-breakpoint
CREATE TABLE `deal_events` (
	`id` text PRIMARY KEY NOT NULL,
	`deal_id` text NOT NULL,
	`seq` integer NOT NULL,
	`type` text NOT NULL,
	`actor` text NOT NULL,
	`actor_user_id` text,
	`payload` text NOT NULL,
	`tx_hash` text,
	`log_index` integer,
	`occurred_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deal_events_deal_seq_idx` ON `deal_events` (`deal_id`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `deal_events_tx_log_idx` ON `deal_events` (`tx_hash`,`log_index`) WHERE "deal_events"."tx_hash" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `deal_proofs` (
	`id` text PRIMARY KEY NOT NULL,
	`deal_id` text NOT NULL,
	`email_verification_id` text NOT NULL,
	`role` text NOT NULL,
	`submitted_by_user_id` text NOT NULL,
	`accept_nullifier` text,
	`tx_hash` text,
	`submitted_at` integer,
	`resolved_at` integer,
	`resolved_type` text,
	`resolved_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`email_verification_id`) REFERENCES `email_verifications`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`submitted_by_user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deal_proofs_verification_accepted_idx` ON `deal_proofs` (`email_verification_id`) WHERE "deal_proofs"."role" IN ('claim','dispute') AND "deal_proofs"."resolved_type" = 'accepted';--> statement-breakpoint
CREATE UNIQUE INDEX `deal_proofs_deal_role_accepted_idx` ON `deal_proofs` (`deal_id`,`role`) WHERE "deal_proofs"."resolved_type" = 'accepted';--> statement-breakpoint
CREATE INDEX `deal_proofs_deal_created_idx` ON `deal_proofs` (`deal_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `deals` (
	`id` text PRIMARY KEY NOT NULL,
	`seller_user_id` text NOT NULL,
	`buyer_user_id` text,
	`listing_verification_id` text NOT NULL,
	`listing_seat_index` integer NOT NULL,
	`provider` text NOT NULL,
	`event_name_display` text NOT NULL,
	`event_name_canonical` text NOT NULL,
	`event_date` text NOT NULL,
	`event_day` integer NOT NULL,
	`venue_display` text,
	`section_display` text NOT NULL,
	`row_display` text NOT NULL,
	`seat_display` text NOT NULL,
	`section` text NOT NULL,
	`row` text NOT NULL,
	`seat` text NOT NULL,
	`seat_hash` text NOT NULL,
	`event_key_hash` text NOT NULL,
	`listing_nullifier` text NOT NULL,
	`seller_name_hint_hash` text,
	`price_cents` integer NOT NULL,
	`fee_bps` integer NOT NULL,
	`fee_cents` integer NOT NULL,
	`seller_payout_cents` integer NOT NULL,
	`comparison_fee_bps` integer NOT NULL,
	`comparison_fee_cents` integer NOT NULL,
	`savings_cents` integer NOT NULL,
	`chain_id` integer NOT NULL,
	`escrow_address` text NOT NULL,
	`onchain_deal_id` text NOT NULL,
	`buyer_transfer_email` text,
	`buyer_email_hash` text,
	`buyer_email_commitment` text,
	`recipient_hint_hash` text,
	`buyer_reserved_until` integer,
	`opened_at` integer,
	`funded_at` integer,
	`transfer_window_ends_at` integer,
	`buyer_verified_at` integer,
	`transfer_marked_at` integer,
	`inspect_window_ends_at` integer,
	`refundable_at` integer,
	`claim_initiated_at` integer,
	`claim_window_ends_at` integer,
	`claim_email_at` integer,
	`resolved_at` integer,
	`resolved_type` text,
	`resolved_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`seller_user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`buyer_user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`listing_verification_id`) REFERENCES `email_verifications`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "deals_price_range" CHECK("deals"."price_cents" BETWEEN 100 AND 1000000),
	CONSTRAINT "deals_fee_split" CHECK("deals"."fee_cents" + "deals"."seller_payout_cents" = "deals"."price_cents"),
	CONSTRAINT "deals_resolved_type" CHECK(("deals"."resolved_at" IS NULL) = ("deals"."resolved_type" IS NULL)),
	CONSTRAINT "deals_resolved_reason" CHECK(("deals"."resolved_type" IS NULL) = ("deals"."resolved_reason" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `deals_onchain_deal_id_idx` ON `deals` (`onchain_deal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `deals_listing_nullifier_active_idx` ON `deals` (`listing_nullifier`) WHERE "deals"."resolved_at" IS NULL AND "deals"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `deals_seller_created_idx` ON `deals` (`seller_user_id`,"created_at" DESC);--> statement-breakpoint
CREATE INDEX `deals_buyer_created_idx` ON `deals` (`buyer_user_id`,"created_at" DESC);--> statement-breakpoint
CREATE INDEX `deals_keeper_refundable_idx` ON `deals` (`refundable_at`) WHERE "deals"."resolved_at" IS NULL AND "deals"."claim_initiated_at" IS NULL AND "deals"."funded_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `deals_keeper_claim_idx` ON `deals` (`claim_window_ends_at`) WHERE "deals"."resolved_at" IS NULL AND "deals"."claim_initiated_at" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `email_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`source` text NOT NULL,
	`provider` text NOT NULL,
	`raw_sha256` text NOT NULL,
	`dkim_domain` text NOT NULL,
	`dkim_selector` text NOT NULL,
	`dkim_public_key_hash` text NOT NULL,
	`email_nullifier` text NOT NULL,
	`email_timestamp` integer NOT NULL,
	`to_email_hash` text NOT NULL,
	`event_name_display` text NOT NULL,
	`event_name_canonical` text NOT NULL,
	`event_date` text NOT NULL,
	`event_day` integer NOT NULL,
	`venue_display` text,
	`event_key_hash` text NOT NULL,
	`tickets` text NOT NULL,
	`recipient_hint_hash` text,
	`name_hint_hash` text,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_verifications_email_nullifier_unique` ON `email_verifications` (`email_nullifier`);--> statement-breakpoint
CREATE INDEX `email_verifications_user_created_idx` ON `email_verifications` (`user_id`,"created_at" DESC);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `sim_balances` (
	`address` text PRIMARY KEY NOT NULL,
	`units` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `sim_chain` (
	`id` text PRIMARY KEY NOT NULL,
	`block_number` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `sim_deals` (
	`onchain_deal_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `sim_logs` (
	`block_number` integer NOT NULL,
	`log_index` integer NOT NULL,
	`tx_hash` text NOT NULL,
	`event_name` text NOT NULL,
	`args` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`block_number`, `log_index`)
);
--> statement-breakpoint
CREATE TABLE `sim_nullifiers` (
	`nullifier` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`deal_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`chain_id` integer NOT NULL,
	`address` text NOT NULL,
	`kind` text NOT NULL,
	`provider_account_ref` text,
	`balance_units` integer DEFAULT 0 NOT NULL,
	`balance_synced_at` integer,
	`last_faucet_claimed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE cascade ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wallets_user_chain_idx` ON `wallets` (`user_id`,`chain_id`) WHERE "wallets"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `wallets_chain_address_idx` ON `wallets` (`chain_id`,`address`);