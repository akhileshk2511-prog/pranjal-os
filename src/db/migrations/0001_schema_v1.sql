CREATE TYPE "public"."activity_type" AS ENUM('call', 'whatsapp', 'sms', 'email', 'instagram', 'note', 'task', 'visit', 'stage_change', 'assignment', 'listing_shared', 'listing_opened', 'document', 'payment', 'enquiry', 'merge', 'offer', 'lease_event', 'deposit_event', 'ai', 'system', 'field_change');--> statement-breakpoint
CREATE TYPE "public"."actor_type" AS ENUM('user', 'system', 'api_key', 'portal_user', 'mcp', 'workflow');--> statement-breakpoint
CREATE TYPE "public"."ad_platform" AS ENUM('meta', 'google');--> statement-breakpoint
CREATE TYPE "public"."agreement_type" AS ENUM('leave_and_licence', 'commercial_lease', 'rental_agreement');--> statement-breakpoint
CREATE TYPE "public"."ai_output_kind" AS ENUM('lead_summary', 'next_action', 'reply_draft', 'call_summary', 'requirement_extract', 'listing_copy', 'photo_caption', 'nl_search', 'nl_report', 'daily_briefing', 'price_suggestion', 'data_quality', 'qa_score');--> statement-breakpoint
CREATE TYPE "public"."ai_output_status" AS ENUM('draft', 'accepted', 'edited', 'rejected', 'auto_applied');--> statement-breakpoint
CREATE TYPE "public"."alert_frequency" AS ENUM('instant', 'daily', 'weekly');--> statement-breakpoint
CREATE TYPE "public"."app_module" AS ENUM('leads', 'contacts', 'owners', 'listings', 'properties', 'buildings', 'projects', 'units', 'matching', 'calls', 'call_queues', 'inbox', 'templates', 'broadcasts', 'tasks', 'visits', 'walk_ins', 'leases', 'deposits', 'keys', 'maintenance', 'deals', 'bookings', 'payments', 'commissions', 'invoices', 'expenses', 'partners', 'campaigns', 'routing', 'automation', 'segments', 'ads', 'cms', 'media', 'reports', 'dashboards', 'targets', 'settings', 'users', 'roles', 'audit', 'integrations', 'api_keys', 'ai');--> statement-breakpoint
CREATE TYPE "public"."approval_kind" AS ENUM('discount', 'booking', 'deletion', 'budget', 'payout', 'refund', 'export', 'price_change');--> statement-breakpoint
CREATE TYPE "public"."approval_status" AS ENUM('pending', 'approved', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."assignment_reason" AS ENUM('rule', 'manual', 'sticky', 'fallback', 'sla_escalation', 'bulk', 'push_to_sales', 'walk_in', 'import');--> statement-breakpoint
CREATE TYPE "public"."audit_action" AS ENUM('create', 'update', 'delete', 'restore', 'export', 'import', 'view_sensitive', 'login', 'logout', 'permission_change', 'merge', 'assign', 'send', 'approve', 'reject');--> statement-breakpoint
CREATE TYPE "public"."bank_purpose" AS ENUM('collection', 'rera_escrow', 'gst', 'stamp_duty', 'brokerage', 'other');--> statement-breakpoint
CREATE TYPE "public"."beneficiary_type" AS ENUM('firm', 'agent', 'co_broker', 'channel_partner');--> statement-breakpoint
CREATE TYPE "public"."booked_via" AS ENUM('crm', 'website', 'portal', 'whatsapp', 'kiosk', 'partner');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('draft', 'kyc_pending', 'pending_approval', 'approved', 'confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."broadcast_status" AS ENUM('draft', 'scheduled', 'sending', 'completed', 'cancelled', 'failed');--> statement-breakpoint
CREATE TYPE "public"."budget_reaction" AS ENUM('within', 'stretch', 'over');--> statement-breakpoint
CREATE TYPE "public"."call_status" AS ENUM('queued', 'ringing', 'in_progress', 'completed', 'missed', 'no_answer', 'busy', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."calling_list_kind" AS ENUM('enquired', 'cold');--> statement-breakpoint
CREATE TYPE "public"."campaign_kind" AS ENUM('project', 'umbrella', 'listing', 'brand', 'calling');--> statement-breakpoint
CREATE TYPE "public"."campaign_status" AS ENUM('draft', 'active', 'paused', 'ended');--> statement-breakpoint
CREATE TYPE "public"."cert_status" AS ENUM('received', 'partial', 'pending', 'not_applicable', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."commission_basis" AS ENUM('percent_of_value', 'months_of_rent', 'fixed', 'slab');--> statement-breakpoint
CREATE TYPE "public"."commission_status" AS ENUM('projected', 'due', 'invoiced', 'paid', 'settled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."consent_purpose" AS ENUM('data_processing', 'marketing', 'transactional', 'calls', 'whatsapp', 'sms', 'email', 'ads_matching');--> statement-breakpoint
CREATE TYPE "public"."consent_status" AS ENUM('granted', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."contact_kind" AS ENUM('person', 'company');--> statement-breakpoint
CREATE TYPE "public"."contact_role" AS ENUM('lead', 'buyer', 'tenant', 'owner', 'landlord', 'co_broker', 'partner', 'vendor', 'developer', 'other');--> statement-breakpoint
CREATE TYPE "public"."conversation_status" AS ENUM('open', 'pending', 'snoozed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."conversion_status" AS ENUM('pending', 'sent', 'failed', 'skipped_no_consent');--> statement-breakpoint
CREATE TYPE "public"."data_scope" AS ENUM('own', 'team', 'branch', 'all');--> statement-breakpoint
CREATE TYPE "public"."deal_party_role" AS ENUM('buyer', 'seller', 'tenant', 'landlord', 'co_broker', 'channel_partner', 'agent', 'witness');--> statement-breakpoint
CREATE TYPE "public"."deal_status" AS ENUM('open', 'won', 'lost', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."deal_type" AS ENUM('rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale');--> statement-breakpoint
CREATE TYPE "public"."delivery_status" AS ENUM('pending', 'sent', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."demand_status" AS ENUM('draft', 'raised', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."deposit_account" AS ENUM('tenant', 'held_by_pranjal', 'held_by_landlord', 'deductions', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."deposit_event" AS ENUM('received', 'transferred_to_landlord', 'deduction', 'refund', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."dialer_mode" AS ENUM('manual', 'preview', 'power');--> statement-breakpoint
CREATE TYPE "public"."direction" AS ENUM('inbound', 'outbound');--> statement-breakpoint
CREATE TYPE "public"."display_price_rule" AS ENUM('show', 'on_request', 'range');--> statement-breakpoint
CREATE TYPE "public"."disposition_category" AS ENUM('connected_positive', 'connected_neutral', 'connected_negative', 'callback', 'not_connected', 'wrong_number', 'dnd');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('title_deed', 'oc', 'cc', 'society_noc', 'index_ii', 'sale_agreement', 'leave_licence', 'property_tax_receipt', 'electricity_bill', 'police_verification', 'pan', 'aadhaar', 'photo', 'address_proof', 'gst_certificate', 'cancelled_cheque', 'mandate', 'rera_certificate', 'other');--> statement-breakpoint
CREATE TYPE "public"."dpdp_request_kind" AS ENUM('access', 'export', 'correction', 'erasure', 'withdraw_consent');--> statement-breakpoint
CREATE TYPE "public"."esign_status" AS ENUM('not_sent', 'sent', 'signed', 'declined', 'expired');--> statement-breakpoint
CREATE TYPE "public"."expense_category" AS ENUM('photography', 'ads', 'legal', 'travel', 'printing', 'staging', 'other');--> statement-breakpoint
CREATE TYPE "public"."facing" AS ENUM('north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west');--> statement-breakpoint
CREATE TYPE "public"."feedback_kind" AS ENUM('nps', 'csat', 'visit', 'closure');--> statement-breakpoint
CREATE TYPE "public"."field_access" AS ENUM('hidden', 'masked', 'read', 'edit');--> statement-breakpoint
CREATE TYPE "public"."field_type" AS ENUM('text', 'long_text', 'number', 'money', 'date', 'datetime', 'boolean', 'select', 'multi_select', 'phone', 'email', 'url', 'user', 'contact');--> statement-breakpoint
CREATE TYPE "public"."financing" AS ENUM('home_loan', 'cash', 'mixed', 'undecided');--> statement-breakpoint
CREATE TYPE "public"."furnishing" AS ENUM('unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play');--> statement-breakpoint
CREATE TYPE "public"."inbound_status" AS ENUM('received', 'processed', 'failed', 'ignored', 'duplicate');--> statement-breakpoint
CREATE TYPE "public"."inspection_kind" AS ENUM('move_in', 'move_out', 'periodic');--> statement-breakpoint
CREATE TYPE "public"."integration_domain" AS ENUM('telephony', 'whatsapp', 'sms', 'email', 'portal', 'meta_ads', 'google_ads', 'maps', 'geocoding', 'storage', 'esign', 'kyc', 'payments', 'llm', 'stt', 'calendar', 'webhook');--> statement-breakpoint
CREATE TYPE "public"."integration_status" AS ENUM('connected', 'error', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."invoice_kind" AS ENUM('brokerage', 'commission', 'renewal', 'other');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('draft', 'issued', 'partially_paid', 'paid', 'void');--> statement-breakpoint
CREATE TYPE "public"."key_action" AS ENUM('check_out', 'check_in', 'handover', 'returned_to_owner', 'lost');--> statement-breakpoint
CREATE TYPE "public"."key_holder_type" AS ENUM('office', 'agent', 'owner', 'tenant', 'vendor', 'other');--> statement-breakpoint
CREATE TYPE "public"."key_status" AS ENUM('in_office', 'checked_out', 'with_owner', 'with_tenant', 'lost');--> statement-breakpoint
CREATE TYPE "public"."kyc_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."lead_intent" AS ENUM('buy', 'rent', 'lease', 'invest', 'sell', 'let_out');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('new', 'open', 'won', 'lost', 'junk', 'dormant');--> statement-breakpoint
CREATE TYPE "public"."lease_party_role" AS ENUM('licensor', 'licensee', 'occupant', 'guarantor', 'poa_holder');--> statement-breakpoint
CREATE TYPE "public"."lease_status" AS ENUM('draft', 'active', 'notice_period', 'expired', 'renewed', 'terminated');--> statement-breakpoint
CREATE TYPE "public"."ledger_side" AS ENUM('debit', 'credit');--> statement-breakpoint
CREATE TYPE "public"."link_event" AS ENUM('open', 'photo_view', 'video_play', 'brochure_download', 'cta_click', 'map_open');--> statement-breakpoint
CREATE TYPE "public"."listing_media_role" AS ENUM('photo', 'video', 'floor_plan', 'tour_360', 'brochure', 'reel', 'master_plan');--> statement-breakpoint
CREATE TYPE "public"."listing_status" AS ENUM('draft', 'available', 'on_hold', 'under_offer', 'sold', 'rented', 'off_market', 'expired');--> statement-breakpoint
CREATE TYPE "public"."listing_type" AS ENUM('resale', 'rent', 'lease', 'new_project', 'pre_leased', 'redevelopment');--> statement-breakpoint
CREATE TYPE "public"."maintenance_status" AS ENUM('open', 'acknowledged', 'awaiting_owner_approval', 'in_progress', 'resolved', 'closed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."mandate_kind" AS ENUM('exclusive', 'non_exclusive', 'open');--> statement-breakpoint
CREATE TYPE "public"."mandate_status" AS ENUM('draft', 'active', 'expired', 'terminated');--> statement-breakpoint
CREATE TYPE "public"."match_band" AS ENUM('strong', 'good', 'fair');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('new', 'shared', 'interested', 'rejected', 'visited', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."media_kind" AS ENUM('image', 'video', 'document', 'audio');--> statement-breakpoint
CREATE TYPE "public"."message_channel" AS ENUM('whatsapp', 'sms', 'email', 'instagram_dm', 'facebook_messenger', 'website_chat');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('queued', 'sent', 'delivered', 'read', 'failed', 'received');--> statement-breakpoint
CREATE TYPE "public"."offer_by" AS ENUM('buyer', 'seller', 'tenant', 'landlord');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('made', 'countered', 'accepted', 'rejected', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TYPE "public"."org_status" AS ENUM('trial', 'active', 'suspended', 'closed');--> statement-breakpoint
CREATE TYPE "public"."otp_purpose" AS ENUM('portal_login', 'kiosk', 'saved_search', 'enquiry', 'staff_login');--> statement-breakpoint
CREATE TYPE "public"."owner_relation" AS ENUM('owner', 'co_owner', 'poa_holder', 'family_rep');--> statement-breakpoint
CREATE TYPE "public"."page_kind" AS ENUM('home', 'landing', 'static', 'legal', 'portal_entry');--> statement-breakpoint
CREATE TYPE "public"."partner_kind" AS ENUM('co_broker', 'channel_partner');--> statement-breakpoint
CREATE TYPE "public"."partner_status" AS ENUM('invited', 'kyc_pending', 'active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."payment_mode" AS ENUM('upi', 'neft', 'rtgs', 'imps', 'cheque', 'cash', 'card', 'gateway');--> statement-breakpoint
CREATE TYPE "public"."payment_plan_kind" AS ENUM('construction_linked', 'time_linked', 'subvention', 'down_payment', 'custom');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'cleared', 'bounced', 'refunded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."payout_status" AS ENUM('pending', 'approved', 'paid', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."perm_action" AS ENUM('view', 'create', 'edit', 'delete', 'export', 'import', 'approve', 'assign');--> statement-breakpoint
CREATE TYPE "public"."pet_policy" AS ENUM('allowed', 'not_allowed', 'negotiable');--> statement-breakpoint
CREATE TYPE "public"."plan_trigger" AS ENUM('on_booking', 'on_agreement', 'days_after_booking', 'construction_milestone', 'on_possession');--> statement-breakpoint
CREATE TYPE "public"."police_verification" AS ENUM('not_started', 'submitted', 'verified', 'not_required');--> statement-breakpoint
CREATE TYPE "public"."portal_kind" AS ENUM('owner', 'tenant', 'buyer', 'partner');--> statement-breakpoint
CREATE TYPE "public"."possession_timeline" AS ENUM('immediate', 'within_3m', 'within_6m', 'within_1y', 'beyond_1y', 'flexible');--> statement-breakpoint
CREATE TYPE "public"."post_kind" AS ENUM('blog', 'guide');--> statement-breakpoint
CREATE TYPE "public"."price_field" AS ENUM('price', 'rent', 'deposit', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."price_qualifier" AS ENUM('fixed', 'negotiable', 'on_request', 'all_inclusive', 'plus_taxes', 'starting_from');--> statement-breakpoint
CREATE TYPE "public"."priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('pre_launch', 'launched', 'under_construction', 'ready', 'completed');--> statement-breakpoint
CREATE TYPE "public"."property_segment" AS ENUM('residential', 'commercial');--> statement-breakpoint
CREATE TYPE "public"."property_type" AS ENUM('apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving', 'office', 'shop', 'showroom', 'warehouse', 'land', 'building');--> statement-breakpoint
CREATE TYPE "public"."publication_channel" AS ENUM('website', '99acres', 'magicbricks', 'housing', 'nobroker', 'square_yards', 'makaan', 'commonfloor', 'instagram', 'facebook', 'partner_network');--> statement-breakpoint
CREATE TYPE "public"."publication_status" AS ENUM('pending', 'live', 'paused', 'removed', 'error');--> statement-breakpoint
CREATE TYPE "public"."publish_status" AS ENUM('draft', 'scheduled', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."purchase_purpose" AS ENUM('self_use', 'investment', 'both');--> statement-breakpoint
CREATE TYPE "public"."queue_item_status" AS ENUM('pending', 'in_progress', 'done', 'skipped', 'dnd_blocked', 'max_attempts');--> statement-breakpoint
CREATE TYPE "public"."queue_status" AS ENUM('draft', 'active', 'paused', 'completed');--> statement-breakpoint
CREATE TYPE "public"."registration_outcome" AS ENUM('submitted', 'accepted', 'duplicate', 'rejected', 'expired', 'converted');--> statement-breakpoint
CREATE TYPE "public"."registration_status" AS ENUM('not_started', 'scheduled', 'registered', 'not_required');--> statement-breakpoint
CREATE TYPE "public"."reminder_channel" AS ENUM('in_app', 'push', 'email', 'whatsapp', 'sms');--> statement-breakpoint
CREATE TYPE "public"."renewal_status" AS ENUM('not_due', 'due_90', 'due_60', 'due_30', 'in_negotiation', 'renewed', 'not_renewing');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('open', 'in_progress', 'completed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."review_source" AS ENUM('google', 'website', 'manual');--> statement-breakpoint
CREATE TYPE "public"."routing_strategy" AS ENUM('specific_user', 'round_robin', 'weighted', 'least_loaded', 'sticky_previous_owner', 'team_queue');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'waiting', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."schedule_status" AS ENUM('upcoming', 'due', 'paid', 'partial', 'overdue', 'waived');--> statement-breakpoint
CREATE TYPE "public"."scrub_status" AS ENUM('not_required', 'pending', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."sentiment" AS ENUM('positive', 'neutral', 'negative', 'mixed');--> statement-breakpoint
CREATE TYPE "public"."share_visibility" AS ENUM('private', 'selected_partners', 'network');--> statement-breakpoint
CREATE TYPE "public"."source_category" AS ENUM('portal', 'social_ads', 'search_ads', 'website', 'messaging', 'phone', 'walk_in', 'referral', 'co_broker', 'channel_partner', 'offline_media', 'email', 'import', 'manual', 'cold_list');--> statement-breakpoint
CREATE TYPE "public"."stage_category" AS ENUM('open', 'won', 'lost');--> statement-breakpoint
CREATE TYPE "public"."subject_type" AS ENUM('lead', 'contact', 'listing', 'property', 'building', 'project', 'unit', 'deal', 'booking', 'lease', 'partner');--> statement-breakpoint
CREATE TYPE "public"."suppression_reason" AS ENUM('dnd_registry', 'opt_out', 'bounced', 'complaint', 'manual', 'invalid');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('pending', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."target_metric" AS ENUM('dials', 'connects', 'talk_minutes', 'leads_contacted', 'visits', 'deals', 'revenue', 'listings_added', 'reviews');--> statement-breakpoint
CREATE TYPE "public"."target_period" AS ENUM('daily', 'weekly', 'monthly', 'quarterly');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('open', 'done', 'cancelled', 'snoozed');--> statement-breakpoint
CREATE TYPE "public"."task_type" AS ENUM('callback', 'follow_up', 'meeting', 'site_visit', 'document', 'payment', 'custom');--> statement-breakpoint
CREATE TYPE "public"."team_kind" AS ENUM('management', 'sales', 'presales', 'calling', 'leasing', 'projects', 'accounts', 'content', 'front_desk');--> statement-breakpoint
CREATE TYPE "public"."telephony_provider" AS ENUM('mock', 'acefone', 'exotel', 'myoperator', 'tata_smartflo', 'knowlarity', 'mcube', 'twilio', 'sip');--> statement-breakpoint
CREATE TYPE "public"."temperature" AS ENUM('hot', 'warm', 'cold');--> statement-breakpoint
CREATE TYPE "public"."template_approval" AS ENUM('draft', 'pending', 'approved', 'rejected', 'paused');--> statement-breakpoint
CREATE TYPE "public"."template_category" AS ENUM('marketing', 'utility', 'authentication', 'service', 'transactional');--> statement-breakpoint
CREATE TYPE "public"."tenant_profile" AS ENUM('family', 'company_lease', 'working_professionals', 'students', 'any');--> statement-breakpoint
CREATE TYPE "public"."touch_kind" AS ENUM('first', 'last', 'other');--> statement-breakpoint
CREATE TYPE "public"."unit_status" AS ENUM('not_released', 'available', 'hold', 'booked', 'sold', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."user_availability" AS ENUM('available', 'away', 'on_leave', 'offline');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('private', 'team', 'org');--> statement-breakpoint
CREATE TYPE "public"."visit_status" AS ENUM('requested', 'scheduled', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled', 'rescheduled');--> statement-breakpoint
CREATE TYPE "public"."visit_type" AS ENUM('site_visit', 'home_visit', 'video_tour', 'office_meeting');--> statement-breakpoint
CREATE TYPE "public"."walk_in_mode" AS ENUM('kiosk', 'front_desk', 'qr');--> statement-breakpoint
CREATE TYPE "public"."workflow_status" AS ENUM('draft', 'active', 'paused', 'archived');--> statement-breakpoint
CREATE TYPE "public"."workflow_trigger" AS ENUM('lead_created', 'stage_changed', 'visit_scheduled', 'visit_completed', 'visit_missed', 'no_activity', 'listing_price_dropped', 'listing_matches_requirement', 'lease_expiring', 'birthday', 'anniversary', 'form_submitted', 'deal_won', 'payment_due', 'manual', 'schedule');--> statement-breakpoint
CREATE TABLE "organisations" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"legal_name" text,
	"gstin" text,
	"rera_number" text,
	"status" "org_status" DEFAULT 'active' NOT NULL,
	"plan" text DEFAULT 'standard' NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"default_locale" text DEFAULT 'en' NOT NULL,
	"branding" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "approval_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "approval_kind" NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"approver_id" uuid,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" uuid,
	"action" "audit_action" NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"summary" text,
	"changes" jsonb,
	"meta" jsonb,
	"ip" "inet",
	"user_agent" text,
	"request_id" text
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"address" text,
	"city" text DEFAULT 'Mumbai' NOT NULL,
	"phone" text,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"working_hours" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_head_office" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_field_definitions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"entity" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" "field_type" NOT NULL,
	"options" jsonb,
	"required" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "field_permissions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"role_id" uuid NOT NULL,
	"entity" text NOT NULL,
	"field" text NOT NULL,
	"access" "field_access" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"branch_id" uuid,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"starts_at" time,
	"ends_at" time
);
--> statement-breakpoint
CREATE TABLE "organisation_domains" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"domain" text NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "otp_challenges" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"phone" text NOT NULL,
	"purpose" "otp_purpose" NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"role_id" uuid NOT NULL,
	"module" "app_module" NOT NULL,
	"action" "perm_action" NOT NULL,
	"scope" "data_scope" DEFAULT 'own' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"default_scope" "data_scope" DEFAULT 'own' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"team_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"is_lead" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"kind" "team_kind" NOT NULL,
	"branch_id" uuid,
	"parent_team_id" uuid,
	"manager_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "user_credentials" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret_encrypted" text,
	CONSTRAINT "user_credentials_userId_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"token_hash" text,
	"device" text,
	"ip" "inet",
	"user_agent" text,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"auth_user_id" uuid,
	"email" text NOT NULL,
	"phone" text,
	"full_name" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"title" text,
	"role_id" uuid NOT NULL,
	"branch_id" uuid,
	"manager_id" uuid,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"territory_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"availability" "user_availability" DEFAULT 'available' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_super_admin" boolean DEFAULT false NOT NULL,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"last_seen_at" timestamp with time zone,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_consents" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"contact_id" uuid NOT NULL,
	"purpose" "consent_purpose" NOT NULL,
	"status" "consent_status" NOT NULL,
	"source" text NOT NULL,
	"notice_version" text,
	"evidence" jsonb,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_merges" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"primary_contact_id" uuid NOT NULL,
	"merged_contact_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_relations" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid NOT NULL,
	"related_contact_id" uuid NOT NULL,
	"relation" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "contact_kind" DEFAULT 'person' NOT NULL,
	"first_name" text,
	"last_name" text,
	"full_name" text NOT NULL,
	"company_name" text,
	"primary_phone" text,
	"phone_normalized" text,
	"alt_phones" text[] DEFAULT '{}'::text[] NOT NULL,
	"whatsapp_phone" text,
	"primary_email" text,
	"alt_emails" text[] DEFAULT '{}'::text[] NOT NULL,
	"roles" "contact_role"[] DEFAULT '{}'::contact_role[] NOT NULL,
	"language" text,
	"is_nri" boolean DEFAULT false NOT NULL,
	"country" text DEFAULT 'IN' NOT NULL,
	"city" text,
	"address" jsonb,
	"date_of_birth" date,
	"anniversary_date" date,
	"owner_user_id" uuid,
	"do_not_contact" boolean DEFAULT false NOT NULL,
	"dnd" boolean DEFAULT false NOT NULL,
	"last_contacted_at" timestamp with time zone,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(full_name,'') || ' ' || coalesce(company_name,'') || ' ' || coalesce(primary_email,'') || ' ' || coalesce(phone_normalized,''))) STORED
);
--> statement-breakpoint
CREATE TABLE "dpdp_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid,
	"kind" "dpdp_request_kind" NOT NULL,
	"status" "request_status" DEFAULT 'open' NOT NULL,
	"requester_phone" text,
	"requester_email" text,
	"due_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"result_media_id" uuid,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "portal_users" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "portal_kind" NOT NULL,
	"contact_id" uuid NOT NULL,
	"partner_id" uuid,
	"phone" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"last_login_ip" "inet"
);
--> statement-breakpoint
CREATE TABLE "suppression_list" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"channel" "message_channel",
	"value" text NOT NULL,
	"reason" "suppression_reason" NOT NULL,
	"source" text,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "taggings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"tag_id" uuid NOT NULL,
	"entity_type" "subject_type" NOT NULL,
	"entity_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"color" text,
	"scope" "subject_type"
);
--> statement-breakpoint
CREATE TABLE "assignment_log" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lead_id" uuid NOT NULL,
	"rule_id" uuid,
	"from_user_id" uuid,
	"to_user_id" uuid,
	"reason" "assignment_reason" NOT NULL,
	"note" text,
	"latency_ms" integer
);
--> statement-breakpoint
CREATE TABLE "campaign_channels" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"campaign_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"sub_source" text,
	"external_ref" text,
	"field_mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"kind" "campaign_kind" NOT NULL,
	"status" "campaign_status" DEFAULT 'draft' NOT NULL,
	"project_id" uuid,
	"micro_market_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"owner_user_id" uuid,
	"start_date" date,
	"end_date" date,
	"budget_paise" bigint,
	"wizard_step" integer DEFAULT 1 NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "lead_collaborators" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lead_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'collaborator' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_enquiries" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lead_id" uuid,
	"contact_id" uuid,
	"source_id" uuid NOT NULL,
	"campaign_id" uuid,
	"sub_source" text,
	"listing_id" uuid,
	"project_id" uuid,
	"external_id" text,
	"message" text,
	"raw_payload" jsonb,
	"is_duplicate" boolean DEFAULT false NOT NULL,
	"dedupe_match" jsonb,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_scores" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lead_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"score" integer NOT NULL,
	"breakdown" jsonb NOT NULL,
	"model" text
);
--> statement-breakpoint
CREATE TABLE "lead_sources" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" "source_category" NOT NULL,
	"parent_id" uuid,
	"quality_weight" integer DEFAULT 50 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"status" "lead_status" DEFAULT 'new' NOT NULL,
	"temperature" "temperature" DEFAULT 'warm' NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"ai_score" integer,
	"ai_score_reason" text,
	"summary" text,
	"next_best_action" text,
	"owner_user_id" uuid,
	"presales_user_id" uuid,
	"team_id" uuid,
	"branch_id" uuid,
	"source_id" uuid NOT NULL,
	"sub_source" text,
	"campaign_id" uuid,
	"channel_partner_id" uuid,
	"co_broker_partner_id" uuid,
	"referred_by_contact_id" uuid,
	"intent" "lead_intent" NOT NULL,
	"segment" "property_segment" DEFAULT 'residential' NOT NULL,
	"property_types" "property_type"[] DEFAULT '{}'::property_type[] NOT NULL,
	"bhk_min" numeric(3, 1),
	"bhk_max" numeric(3, 1),
	"carpet_min_sqft" numeric(10, 2),
	"carpet_max_sqft" numeric(10, 2),
	"budget_min_paise" bigint,
	"budget_max_paise" bigint,
	"rent_max_paise" bigint,
	"deposit_max_paise" bigint,
	"micro_market_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"locality_notes" text,
	"project_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"possession" "possession_timeline",
	"move_in_by" date,
	"furnishing" "furnishing"[] DEFAULT '{}'::furnishing[] NOT NULL,
	"parking_required" integer,
	"purpose" "purchase_purpose",
	"financing" "financing",
	"loan_preapproved" boolean,
	"tenant_profile" "tenant_profile",
	"pets_required" boolean,
	"is_nri" boolean DEFAULT false NOT NULL,
	"language" text,
	"re_engaged_count" integer DEFAULT 0 NOT NULL,
	"last_enquiry_at" timestamp with time zone,
	"assigned_at" timestamp with time zone,
	"first_contacted_at" timestamp with time zone,
	"time_to_assign_seconds" integer,
	"time_to_first_contact_seconds" integer,
	"sla_due_at" timestamp with time zone,
	"sla_breached" boolean DEFAULT false NOT NULL,
	"next_follow_up_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone,
	"visits_count" integer DEFAULT 0 NOT NULL,
	"won_at" timestamp with time zone,
	"lost_at" timestamp with time zone,
	"lost_reason_id" uuid,
	"lost_note" text,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lost_reasons" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"deal_types" "deal_type"[] DEFAULT '{}'::deal_type[] NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipelines" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"deal_type" "deal_type" NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"revival_rules" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routing_rules" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"priority" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"conditions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"strategy" "routing_strategy" NOT NULL,
	"target_user_id" uuid,
	"target_team_id" uuid,
	"target_user_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"weights" jsonb,
	"respect_availability" boolean DEFAULT true NOT NULL,
	"stickiness" boolean DEFAULT true NOT NULL,
	"cap_per_user" integer,
	"fallback_user_id" uuid,
	"sla_minutes" integer,
	"escalation" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routing_state" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"rule_id" uuid NOT NULL,
	"last_assigned_user_id" uuid,
	"cursor" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_short_codes" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"campaign_id" uuid,
	"short_code" text NOT NULL,
	"keyword" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stage_history" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lead_id" uuid NOT NULL,
	"from_stage_id" uuid,
	"to_stage_id" uuid NOT NULL,
	"seconds_in_previous" integer,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "stages" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"pipeline_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" "stage_category" DEFAULT 'open' NOT NULL,
	"position" integer NOT NULL,
	"probability" integer DEFAULT 0 NOT NULL,
	"color" text,
	"required_fields" text[] DEFAULT '{}'::text[] NOT NULL,
	"sla_minutes" integer,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracking_emails" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"campaign_id" uuid,
	"source_id" uuid,
	"address" text NOT NULL,
	"parser" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracking_numbers" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"campaign_id" uuid,
	"source_id" uuid,
	"provider" "telephony_provider" DEFAULT 'mock' NOT NULL,
	"number" text NOT NULL,
	"label" text,
	"forward_to" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "utm_touches" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lead_id" uuid,
	"contact_id" uuid,
	"touch" "touch_kind" NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_term" text,
	"utm_content" text,
	"gclid" text,
	"fbclid" text,
	"landing_page" text,
	"referrer" text,
	"ip" "inet",
	"user_agent" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"type" "activity_type" NOT NULL,
	"subject_type" "subject_type" NOT NULL,
	"subject_id" uuid NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid,
	"listing_id" uuid,
	"deal_id" uuid,
	"lease_id" uuid,
	"actor_user_id" uuid,
	"ref_table" text,
	"ref_id" uuid,
	"title" text NOT NULL,
	"body" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"shared_with_portal" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "broadcast_recipients" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"broadcast_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"lead_id" uuid,
	"message_id" uuid,
	"status" "message_status" DEFAULT 'queued' NOT NULL,
	"skipped_reason" text
);
--> statement-breakpoint
CREATE TABLE "broadcasts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"channel" "message_channel" NOT NULL,
	"template_id" uuid,
	"segment_id" uuid,
	"status" "broadcast_status" DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"throttle_per_minute" integer DEFAULT 60 NOT NULL,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_queue_items" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"queue_id" uuid NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid,
	"phone" text NOT NULL,
	"status" "queue_item_status" DEFAULT 'pending' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"assigned_user_id" uuid,
	"locked_by" uuid,
	"locked_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone,
	"last_disposition_id" uuid
);
--> statement-breakpoint
CREATE TABLE "call_queue_members" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"queue_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"daily_target" integer
);
--> statement-breakpoint
CREATE TABLE "call_queues" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"campaign_id" uuid,
	"mode" "dialer_mode" DEFAULT 'preview' NOT NULL,
	"list_kind" "calling_list_kind" NOT NULL,
	"uses140_series" boolean DEFAULT false NOT NULL,
	"caller_id_number" text,
	"dnd_scrub" "scrub_status" DEFAULT 'pending' NOT NULL,
	"script_id" uuid,
	"retry_rules" jsonb DEFAULT '{"maxAttempts":3,"byDisposition":{}}'::jsonb NOT NULL,
	"calling_hours" jsonb DEFAULT '{"from":"09:00","to":"21:00","days":[1,2,3,4,5,6]}'::jsonb NOT NULL,
	"status" "queue_status" DEFAULT 'draft' NOT NULL,
	"filter_definition" jsonb,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_recordings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"call_id" uuid NOT NULL,
	"media_id" uuid,
	"provider_url" text,
	"duration_seconds" integer,
	"transcription_status" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_scripts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"campaign_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"content" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lead_id" uuid,
	"contact_id" uuid,
	"user_id" uuid,
	"direction" "direction" NOT NULL,
	"status" "call_status" DEFAULT 'queued' NOT NULL,
	"provider" "telephony_provider" DEFAULT 'mock' NOT NULL,
	"provider_call_id" text,
	"from_number" text,
	"to_number" text,
	"masked" boolean DEFAULT true NOT NULL,
	"tracking_number_id" uuid,
	"queue_id" uuid,
	"queue_item_id" uuid,
	"is_insta_call" boolean DEFAULT false NOT NULL,
	"is_external_log" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"duration_seconds" integer,
	"talk_seconds" integer,
	"disposition_id" uuid,
	"notes" text,
	"next_step" text,
	"follow_up_at" timestamp with time zone,
	"cost_paise" bigint
);
--> statement-breakpoint
CREATE TABLE "canned_replies" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"shortcut" text,
	"body" text NOT NULL,
	"channel" "message_channel"
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"channel" "message_channel" NOT NULL,
	"contact_id" uuid,
	"lead_id" uuid,
	"assigned_user_id" uuid,
	"status" "conversation_status" DEFAULT 'open' NOT NULL,
	"provider" text DEFAULT 'mock' NOT NULL,
	"external_thread_id" text,
	"channel_address" text,
	"last_message_at" timestamp with time zone,
	"last_inbound_at" timestamp with time zone,
	"last_message_preview" text,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"snoozed_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "dispositions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"category" "disposition_category" NOT NULL,
	"hotkey" text,
	"requires_follow_up" boolean DEFAULT false NOT NULL,
	"ends_queue_item" boolean DEFAULT true NOT NULL,
	"retry_after_minutes" integer,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"from_name" text NOT NULL,
	"segment_id" uuid,
	"template_id" uuid,
	"design" jsonb,
	"status" "broadcast_status" DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"channel" "message_channel" NOT NULL,
	"name" text NOT NULL,
	"category" "template_category" NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"header" jsonb,
	"subject" text,
	"body" text NOT NULL,
	"html" text,
	"variables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"footer" text,
	"buttons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approval" "template_approval" DEFAULT 'draft' NOT NULL,
	"provider_template_id" text,
	"dlt_template_id" text,
	"sender_id" text,
	"rejection_reason" text
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"conversation_id" uuid NOT NULL,
	"channel" "message_channel" NOT NULL,
	"direction" "direction" NOT NULL,
	"contact_id" uuid,
	"lead_id" uuid,
	"sender_user_id" uuid,
	"template_id" uuid,
	"broadcast_id" uuid,
	"tracked_link_id" uuid,
	"body" text,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_internal_note" boolean DEFAULT false NOT NULL,
	"is_ai_draft" boolean DEFAULT false NOT NULL,
	"status" "message_status" DEFAULT 'queued' NOT NULL,
	"provider" text DEFAULT 'mock' NOT NULL,
	"provider_message_id" text,
	"error" text,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"ip" "inet"
);
--> statement-breakpoint
CREATE TABLE "qa_scorecards" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"call_id" uuid NOT NULL,
	"reviewer_id" uuid,
	"scores" jsonb NOT NULL,
	"total" integer NOT NULL,
	"comments" text
);
--> statement-breakpoint
CREATE TABLE "tracked_link_events" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"link_id" uuid NOT NULL,
	"event" "link_event" NOT NULL,
	"meta" jsonb,
	"ip_hash" text,
	"user_agent" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracked_links" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"target_url" text NOT NULL,
	"listing_id" uuid,
	"lead_id" uuid,
	"contact_id" uuid,
	"message_id" uuid,
	"shared_by" uuid,
	"channel" "message_channel",
	"open_count" integer DEFAULT 0 NOT NULL,
	"first_opened_at" timestamp with time zone,
	"last_opened_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "transcripts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"call_id" uuid NOT NULL,
	"recording_id" uuid,
	"language" text,
	"text" text NOT NULL,
	"segments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text,
	"sentiment" "sentiment",
	"talk_listen_ratio" numeric(5, 2),
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"extracted_requirement" jsonb,
	"model" text
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"user_id" uuid,
	"contact_id" uuid,
	"channel" "reminder_channel" NOT NULL,
	"send_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"status" "delivery_status" DEFAULT 'pending' NOT NULL,
	"job_id" text
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"agent_user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"name" text,
	"stops" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total_distance_m" integer,
	"total_duration_s" integer
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"type" "task_type" NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"assignee_id" uuid NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid,
	"listing_id" uuid,
	"deal_id" uuid,
	"lease_id" uuid,
	"due_at" timestamp with time zone,
	"remind_at" timestamp with time zone,
	"priority" "priority" DEFAULT 'normal' NOT NULL,
	"status" "task_status" DEFAULT 'open' NOT NULL,
	"completed_at" timestamp with time zone,
	"outcome" text,
	"recurrence_rule" text,
	"parent_task_id" uuid,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "visit_feedback" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"visit_id" uuid NOT NULL,
	"listing_id" uuid,
	"submitted_by" text NOT NULL,
	"interest_level" smallint,
	"liked" text,
	"disliked" text,
	"budget_reaction" "budget_reaction",
	"next_step" text,
	"close_probability" smallint,
	"rating" smallint,
	"comments" text,
	"shared_with_owner" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visit_listings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"visit_id" uuid NOT NULL,
	"listing_id" uuid,
	"unit_id" uuid,
	"sequence" smallint DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"eta" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"type" "visit_type" DEFAULT 'site_visit' NOT NULL,
	"status" "visit_status" DEFAULT 'scheduled' NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid NOT NULL,
	"agent_user_id" uuid NOT NULL,
	"project_id" uuid,
	"route_id" uuid,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"meeting_point" text,
	"key_pickup_note" text,
	"owner_availability_confirmed" boolean DEFAULT false NOT NULL,
	"invitees" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"booked_via" "booked_via" DEFAULT 'crm' NOT NULL,
	"reschedule_token" text,
	"confirmed_at" timestamp with time zone,
	"check_in_at" timestamp with time zone,
	"check_in_lat" numeric(9, 6),
	"check_in_lng" numeric(9, 6),
	"check_in_distance_m" integer,
	"check_in_photo_media_id" uuid,
	"check_out_at" timestamp with time zone,
	"revisit_number" smallint DEFAULT 1 NOT NULL,
	"cancel_reason" text,
	"client_device_id" text
);
--> statement-breakpoint
CREATE TABLE "walk_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"branch_id" uuid,
	"mode" "walk_in_mode" NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"otp_verified" boolean DEFAULT false NOT NULL,
	"requirement" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"contact_id" uuid,
	"lead_id" uuid,
	"assigned_user_id" uuid,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_at" timestamp with time zone,
	"attended_at" timestamp with time zone,
	"left_at" timestamp with time zone,
	"matched_listing_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"whatsapp_sent_at" timestamp with time zone,
	"consent_given" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "amenities" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"icon" text
);
--> statement-breakpoint
CREATE TABLE "buildings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"micro_market_id" uuid NOT NULL,
	"developer_id" uuid,
	"address" text,
	"landmark" text,
	"pincode" text,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"year_built" smallint,
	"total_floors" smallint,
	"wings" text[] DEFAULT '{}'::text[] NOT NULL,
	"units_count" integer,
	"oc_status" "cert_status" DEFAULT 'unknown' NOT NULL,
	"cc_status" "cert_status" DEFAULT 'unknown' NOT NULL,
	"society_registered" boolean,
	"amenity_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"description" text,
	"stats" jsonb,
	"is_published" boolean DEFAULT false NOT NULL,
	"seo" jsonb,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(address,'') || ' ' || coalesce(landmark,''))) STORED
);
--> statement-breakpoint
CREATE TABLE "construction_milestones" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"tower_id" uuid,
	"name" text NOT NULL,
	"sequence" integer NOT NULL,
	"planned_date" date,
	"achieved_at" timestamp with time zone,
	"proof_media_id" uuid
);
--> statement-breakpoint
CREATE TABLE "developers" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"website" text,
	"logo_media_id" uuid,
	"description" text,
	"is_partner" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "floors" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"tower_id" uuid NOT NULL,
	"number" smallint NOT NULL,
	"label" text,
	"floor_rise_paise_per_sqft" bigint
);
--> statement-breakpoint
CREATE TABLE "listing_documents" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"listing_id" uuid,
	"property_id" uuid,
	"kind" "document_kind" NOT NULL,
	"media_id" uuid NOT NULL,
	"verified_at" timestamp with time zone,
	"verified_by" uuid,
	"expires_at" timestamp with time zone,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "listing_media" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"listing_id" uuid,
	"property_id" uuid,
	"building_id" uuid,
	"project_id" uuid,
	"media_id" uuid NOT NULL,
	"role" "listing_media_role" DEFAULT 'photo' NOT NULL,
	"room_tag" text,
	"caption" text,
	"alt" text,
	"position" integer DEFAULT 0 NOT NULL,
	"is_cover" boolean DEFAULT false NOT NULL,
	"is_actual_photo" boolean DEFAULT true NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing_publications" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"listing_id" uuid NOT NULL,
	"channel" "publication_channel" NOT NULL,
	"status" "publication_status" DEFAULT 'pending' NOT NULL,
	"external_id" text,
	"external_url" text,
	"published_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"slug" text NOT NULL,
	"property_id" uuid NOT NULL,
	"unit_id" uuid,
	"project_id" uuid,
	"mandate_id" uuid,
	"listing_type" "listing_type" NOT NULL,
	"status" "listing_status" DEFAULT 'draft' NOT NULL,
	"title" text NOT NULL,
	"title_is_ai" boolean DEFAULT false NOT NULL,
	"description" text,
	"highlights" text[] DEFAULT '{}'::text[] NOT NULL,
	"price_paise" bigint,
	"rent_paise_monthly" bigint,
	"deposit_paise" bigint,
	"maintenance_included" boolean,
	"price_qualifier" "price_qualifier" DEFAULT 'negotiable' NOT NULL,
	"price_per_sqft_paise" bigint,
	"brokerage_terms" text,
	"brokerage_percent" numeric(5, 2),
	"brokerage_months" numeric(4, 2),
	"available_from" date,
	"lock_in_months" smallint,
	"preferred_tenants" "tenant_profile"[] DEFAULT '{}'::tenant_profile[] NOT NULL,
	"pet_policy" "pet_policy",
	"exclusive" boolean DEFAULT false NOT NULL,
	"agent_user_id" uuid,
	"micro_market_id" uuid NOT NULL,
	"building_id" uuid,
	"property_type" "property_type" NOT NULL,
	"segment" "property_segment" NOT NULL,
	"bhk" numeric(3, 1),
	"carpet_sqft" numeric(10, 2),
	"furnishing" "furnishing",
	"floor_number" smallint,
	"parking_count" smallint,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"headline" text,
	"seo" jsonb,
	"featured" boolean DEFAULT false NOT NULL,
	"display_price_rule" "display_price_rule" DEFAULT 'show' NOT NULL,
	"hide_unit_number" boolean DEFAULT true NOT NULL,
	"video_url" text,
	"tour_url" text,
	"reel_url" text,
	"photo_ready" boolean DEFAULT false NOT NULL,
	"photo_readiness" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"verified_at" timestamp with time zone,
	"verified_by" uuid,
	"last_visited_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"previous_price_paise" bigint,
	"price_changed_at" timestamp with time zone,
	"view_count" integer DEFAULT 0 NOT NULL,
	"enquiry_count" integer DEFAULT 0 NOT NULL,
	"share_count" integer DEFAULT 0 NOT NULL,
	"visit_count" integer DEFAULT 0 NOT NULL,
	"internal_notes" text,
	"search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('simple', coalesce(code,'') || ' ' || coalesce(title,'')), 'A') || setweight(to_tsvector('english', coalesce(description,'')), 'C')) STORED
);
--> statement-breakpoint
CREATE TABLE "mandates" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"property_id" uuid NOT NULL,
	"owner_contact_id" uuid NOT NULL,
	"kind" "mandate_kind" NOT NULL,
	"status" "mandate_status" DEFAULT 'draft' NOT NULL,
	"start_date" date,
	"end_date" date,
	"commission_percent" numeric(5, 2),
	"commission_months" numeric(4, 2),
	"commission_terms" text,
	"agreement_media_id" uuid,
	"signed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "micro_markets" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"parent_id" uuid,
	"city" text DEFAULT 'Mumbai' NOT NULL,
	"pincodes" text[] DEFAULT '{}'::text[] NOT NULL,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"boundary" jsonb,
	"is_primary" boolean DEFAULT false NOT NULL,
	"is_published" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_plan_stages" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"plan_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"name" text NOT NULL,
	"percent" numeric(6, 3) NOT NULL,
	"trigger" "plan_trigger" NOT NULL,
	"days_offset" integer,
	"milestone_id" uuid
);
--> statement-breakpoint
CREATE TABLE "payment_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "payment_plan_kind" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_history" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"listing_id" uuid NOT NULL,
	"field" "price_field" NOT NULL,
	"old_paise" bigint,
	"new_paise" bigint
);
--> statement-breakpoint
CREATE TABLE "pricing_schemes" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"base_rate_paise_per_sqft" bigint NOT NULL,
	"floor_rise_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"plc_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"parking_paise" bigint,
	"other_charges" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"developer_id" uuid,
	"micro_market_id" uuid NOT NULL,
	"address" text,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"rera_numbers" text[] DEFAULT '{}'::text[] NOT NULL,
	"rera_checked_at" timestamp with time zone,
	"rera_qr_media_id" uuid,
	"status" "project_status" NOT NULL,
	"launch_date" date,
	"possession_date" date,
	"land_area_sqft" numeric(10, 2),
	"configurations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price_from_paise" bigint,
	"price_to_paise" bigint,
	"amenity_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"brochure_media_id" uuid,
	"description" text,
	"highlights" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_mandated" boolean DEFAULT false NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"seo" jsonb,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,''))) STORED
);
--> statement-breakpoint
CREATE TABLE "properties" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"building_id" uuid,
	"unit_id" uuid,
	"micro_market_id" uuid NOT NULL,
	"property_type" "property_type" NOT NULL,
	"segment" "property_segment" DEFAULT 'residential' NOT NULL,
	"wing" text,
	"unit_number" text,
	"floor_number" smallint,
	"total_floors" smallint,
	"bhk" numeric(3, 1),
	"bathrooms" smallint,
	"balconies" smallint,
	"carpet_sqft" numeric(10, 2),
	"built_up_sqft" numeric(10, 2),
	"super_built_up_sqft" numeric(10, 2),
	"facing" "facing",
	"view" text,
	"furnishing" "furnishing",
	"furnishing_inventory" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"covered_parking" smallint DEFAULT 0 NOT NULL,
	"open_parking" smallint DEFAULT 0 NOT NULL,
	"age_years" smallint,
	"oc_status" "cert_status" DEFAULT 'unknown' NOT NULL,
	"cc_status" "cert_status" DEFAULT 'unknown' NOT NULL,
	"address" text,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"maintenance_paise_monthly" bigint,
	"property_tax_paise_yearly" bigint,
	"amenity_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"keys_location" text,
	"workstations" integer,
	"cabins" smallint,
	"power_load_kw" numeric(8, 2),
	"internal_notes" text
);
--> statement-breakpoint
CREATE TABLE "property_owners" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"property_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"relation" "owner_relation" DEFAULT 'owner' NOT NULL,
	"share_percent" numeric(5, 2),
	"is_primary" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "towers" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"building_id" uuid,
	"name" text NOT NULL,
	"floors_count" smallint NOT NULL,
	"units_per_floor" smallint,
	"rera_number" text,
	"possession_date" date,
	"construction_stage" text,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unit_holds" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"unit_id" uuid NOT NULL,
	"lead_id" uuid,
	"user_id" uuid,
	"partner_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"release_reason" text
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"tower_id" uuid NOT NULL,
	"floor_id" uuid NOT NULL,
	"unit_number" text NOT NULL,
	"bhk" numeric(3, 1),
	"unit_type" text,
	"carpet_sqft" numeric(10, 2),
	"built_up_sqft" numeric(10, 2),
	"super_built_up_sqft" numeric(10, 2),
	"facing" "facing",
	"view" text,
	"plc_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"pricing_scheme_id" uuid,
	"status" "unit_status" DEFAULT 'available' NOT NULL,
	"hold_by_user_id" uuid,
	"hold_lead_id" uuid,
	"hold_expires_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"saved_search_id" uuid,
	"lead_id" uuid,
	"listing_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"channel" "message_channel" NOT NULL,
	"status" "delivery_status" DEFAULT 'pending' NOT NULL,
	"message_id" uuid,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"listing_id" uuid,
	"unit_id" uuid,
	"lead_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"band" "match_band" NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"algorithm_version" integer DEFAULT 1 NOT NULL,
	"status" "match_status" DEFAULT 'new' NOT NULL,
	"shared_at" timestamp with time zone,
	"shared_by" uuid,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_searches" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid NOT NULL,
	"lead_id" uuid,
	"name" text,
	"criteria" jsonb NOT NULL,
	"channels" "message_channel"[] NOT NULL,
	"frequency" "alert_frequency" DEFAULT 'instant' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_via" text DEFAULT 'website' NOT NULL,
	"unsubscribe_token" text NOT NULL,
	"last_run_at" timestamp with time zone,
	"matches_sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposit_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"lease_id" uuid NOT NULL,
	"entry_group_id" uuid NOT NULL,
	"event" "deposit_event" NOT NULL,
	"account" "deposit_account" NOT NULL,
	"side" "ledger_side" NOT NULL,
	"amount_paise" bigint NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"reference" text,
	"proof_media_id" uuid,
	"note" text,
	"shared_with_tenant_at" timestamp with time zone,
	"shared_with_landlord_at" timestamp with time zone,
	"acknowledged_by_tenant_at" timestamp with time zone,
	"acknowledged_by_landlord_at" timestamp with time zone,
	CONSTRAINT "deposit_amount_positive" CHECK (amount_paise > 0)
);
--> statement-breakpoint
CREATE TABLE "inspections" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lease_id" uuid,
	"property_id" uuid NOT NULL,
	"kind" "inspection_kind" NOT NULL,
	"inspector_user_id" uuid,
	"scheduled_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"meter_readings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"signed_by_tenant_at" timestamp with time zone,
	"signed_by_landlord_at" timestamp with time zone,
	"report_media_id" uuid,
	"damages_paise" bigint
);
--> statement-breakpoint
CREATE TABLE "key_movements" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"key_id" uuid NOT NULL,
	"action" "key_action" NOT NULL,
	"to_holder_type" "key_holder_type",
	"to_user_id" uuid,
	"to_contact_id" uuid,
	"visit_id" uuid,
	"purpose" text,
	"due_back_at" timestamp with time zone,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lease_parties" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lease_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"role" "lease_party_role" NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leases" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"property_id" uuid NOT NULL,
	"listing_id" uuid,
	"deal_id" uuid,
	"agent_user_id" uuid,
	"agreement_type" "agreement_type" DEFAULT 'leave_and_licence' NOT NULL,
	"status" "lease_status" DEFAULT 'draft' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"lock_in_months" smallint,
	"notice_period_days" smallint DEFAULT 30 NOT NULL,
	"rent_paise_monthly" bigint NOT NULL,
	"escalation_percent" numeric(5, 2),
	"escalation_every_months" smallint,
	"deposit_paise" bigint NOT NULL,
	"maintenance_by" text DEFAULT 'owner' NOT NULL,
	"rent_due_day" smallint DEFAULT 5 NOT NULL,
	"registration_status" "registration_status" DEFAULT 'not_started' NOT NULL,
	"registration_number" text,
	"registered_at" timestamp with time zone,
	"police_verification" "police_verification" DEFAULT 'not_started' NOT NULL,
	"police_verification_ref" text,
	"agreement_media_id" uuid,
	"renewal_status" "renewal_status" DEFAULT 'not_due' NOT NULL,
	"renewed_from_lease_id" uuid,
	"brokerage_paise" bigint,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "maintenance_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lease_id" uuid,
	"property_id" uuid NOT NULL,
	"raised_by_contact_id" uuid,
	"title" text NOT NULL,
	"description" text,
	"category" text,
	"priority" "priority" DEFAULT 'normal' NOT NULL,
	"status" "maintenance_status" DEFAULT 'open' NOT NULL,
	"assigned_user_id" uuid,
	"vendor_contact_id" uuid,
	"estimate_paise" bigint,
	"owner_approved_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_keys" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"property_id" uuid NOT NULL,
	"label" text NOT NULL,
	"tag_number" text,
	"copies" smallint DEFAULT 1 NOT NULL,
	"status" "key_status" DEFAULT 'in_office' NOT NULL,
	"holder_type" "key_holder_type" DEFAULT 'office' NOT NULL,
	"holder_user_id" uuid,
	"holder_contact_id" uuid,
	"location" text,
	"due_back_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rent_schedules" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"lease_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"due_date" date NOT NULL,
	"amount_paise" bigint NOT NULL,
	"paid_paise" bigint DEFAULT 0 NOT NULL,
	"status" "schedule_status" DEFAULT 'upcoming' NOT NULL,
	"payment_id" uuid
);
--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid,
	"label" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_name" text NOT NULL,
	"account_number_masked" text NOT NULL,
	"account_number_encrypted" text,
	"ifsc" text NOT NULL,
	"purpose" "bank_purpose" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_applicants" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"booking_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"share_percent" numeric(5, 2)
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"deal_id" uuid,
	"project_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"lead_id" uuid,
	"channel_partner_id" uuid,
	"status" "booking_status" DEFAULT 'draft' NOT NULL,
	"booking_amount_paise" bigint,
	"agreement_value_paise" bigint,
	"cost_sheet_id" uuid,
	"payment_plan_id" uuid,
	"esign_status" "esign_status" DEFAULT 'not_sent' NOT NULL,
	"esign_ref" text,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text
);
--> statement-breakpoint
CREATE TABLE "commission_rules" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"deal_type" "deal_type",
	"project_id" uuid,
	"beneficiary" "beneficiary_type" NOT NULL,
	"basis" "commission_basis" NOT NULL,
	"percent" numeric(6, 3),
	"months" numeric(4, 2),
	"fixed_paise" bigint,
	"slabs" jsonb,
	"split" jsonb,
	"priority" smallint DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commissions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"deal_id" uuid,
	"booking_id" uuid,
	"lease_id" uuid,
	"rule_id" uuid,
	"beneficiary" "beneficiary_type" NOT NULL,
	"user_id" uuid,
	"partner_id" uuid,
	"base_paise" bigint NOT NULL,
	"amount_paise" bigint NOT NULL,
	"gst_paise" bigint DEFAULT 0 NOT NULL,
	"tds_paise" bigint DEFAULT 0 NOT NULL,
	"status" "commission_status" DEFAULT 'projected' NOT NULL,
	"due_date" date,
	"invoice_id" uuid,
	"payout_id" uuid
);
--> statement-breakpoint
CREATE TABLE "cost_sheets" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"unit_id" uuid NOT NULL,
	"lead_id" uuid,
	"pricing_scheme_id" uuid,
	"payment_plan_id" uuid,
	"lines" jsonb NOT NULL,
	"discount_paise" bigint DEFAULT 0 NOT NULL,
	"total_paise" bigint NOT NULL,
	"valid_until" timestamp with time zone,
	"pdf_media_id" uuid
);
--> statement-breakpoint
CREATE TABLE "deal_participants" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"deal_id" uuid NOT NULL,
	"role" "deal_party_role" NOT NULL,
	"contact_id" uuid,
	"user_id" uuid,
	"partner_id" uuid
);
--> statement-breakpoint
CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"deal_type" "deal_type" NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"status" "deal_status" DEFAULT 'open' NOT NULL,
	"lead_id" uuid,
	"primary_contact_id" uuid NOT NULL,
	"listing_id" uuid,
	"property_id" uuid,
	"unit_id" uuid,
	"owner_contact_id" uuid,
	"co_broker_partner_id" uuid,
	"channel_partner_id" uuid,
	"agent_user_id" uuid,
	"value_paise" bigint,
	"expected_close_date" date,
	"token_paise" bigint,
	"token_received_at" timestamp with time zone,
	"agreement_date" date,
	"closed_at" timestamp with time zone,
	"lost_reason_id" uuid,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "demands" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"booking_id" uuid NOT NULL,
	"plan_stage_id" uuid,
	"milestone_id" uuid,
	"amount_paise" bigint NOT NULL,
	"gst_paise" bigint DEFAULT 0 NOT NULL,
	"interest_paise" bigint DEFAULT 0 NOT NULL,
	"due_date" date NOT NULL,
	"status" "demand_status" DEFAULT 'draft' NOT NULL,
	"bank_account_id" uuid,
	"pdf_media_id" uuid,
	"sent_at" timestamp with time zone,
	"sent_channels" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"category" "expense_category" NOT NULL,
	"deal_id" uuid,
	"listing_id" uuid,
	"campaign_id" uuid,
	"vendor" text,
	"amount_paise" bigint NOT NULL,
	"gst_paise" bigint DEFAULT 0 NOT NULL,
	"incurred_on" date NOT NULL,
	"receipt_media_id" uuid,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"kind" "invoice_kind" NOT NULL,
	"bill_to_contact_id" uuid,
	"bill_to_partner_id" uuid,
	"from_partner_id" uuid,
	"deal_id" uuid,
	"lease_id" uuid,
	"issue_date" date NOT NULL,
	"due_date" date,
	"place_of_supply" text DEFAULT '27-Maharashtra' NOT NULL,
	"gstin" text,
	"sac_code" text DEFAULT '997221' NOT NULL,
	"lines" jsonb NOT NULL,
	"subtotal_paise" bigint NOT NULL,
	"cgst_paise" bigint DEFAULT 0 NOT NULL,
	"sgst_paise" bigint DEFAULT 0 NOT NULL,
	"igst_paise" bigint DEFAULT 0 NOT NULL,
	"tds_paise" bigint DEFAULT 0 NOT NULL,
	"total_paise" bigint NOT NULL,
	"status" "invoice_status" DEFAULT 'draft' NOT NULL,
	"pdf_media_id" uuid
);
--> statement-breakpoint
CREATE TABLE "kyc_documents" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid NOT NULL,
	"booking_id" uuid,
	"partner_id" uuid,
	"kind" "document_kind" NOT NULL,
	"number_masked" text,
	"number_hash" text,
	"media_id" uuid NOT NULL,
	"status" "kyc_status" DEFAULT 'pending' NOT NULL,
	"verified_via" text,
	"verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"deal_id" uuid NOT NULL,
	"parent_offer_id" uuid,
	"made_by" "offer_by" NOT NULL,
	"amount_paise" bigint NOT NULL,
	"terms" text,
	"status" "offer_status" DEFAULT 'made' NOT NULL,
	"valid_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid,
	"deal_id" uuid,
	"booking_id" uuid,
	"lease_id" uuid,
	"demand_id" uuid,
	"invoice_id" uuid,
	"amount_paise" bigint NOT NULL,
	"gst_paise" bigint DEFAULT 0 NOT NULL,
	"tds_paise" bigint DEFAULT 0 NOT NULL,
	"mode" "payment_mode" NOT NULL,
	"reference" text,
	"bank_account_id" uuid,
	"gateway_order_id" text,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"received_at" timestamp with time zone,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"partner_id" uuid,
	"user_id" uuid,
	"amount_paise" bigint NOT NULL,
	"tds_paise" bigint DEFAULT 0 NOT NULL,
	"status" "payout_status" DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"reference" text
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"code" text NOT NULL,
	"payment_id" uuid NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pdf_media_id" uuid
);
--> statement-breakpoint
CREATE TABLE "partner_brokerage_slabs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slabs" jsonb NOT NULL,
	"valid_from" date,
	"valid_to" date
);
--> statement-breakpoint
CREATE TABLE "partner_listing_shares" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"listing_id" uuid NOT NULL,
	"partner_id" uuid,
	"visibility" "share_visibility" NOT NULL,
	"split_percent" numeric(5, 2),
	"hide_owner_details" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_registrations" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"partner_id" uuid NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid NOT NULL,
	"project_id" uuid,
	"listing_id" uuid,
	"outcome" "registration_outcome" DEFAULT 'submitted' NOT NULL,
	"protection_until" timestamp with time zone,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "partners" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "partner_kind" NOT NULL,
	"contact_id" uuid NOT NULL,
	"firm_name" text NOT NULL,
	"rera_number" text,
	"pan_masked" text,
	"pan_hash" text,
	"gstin" text,
	"bank_account_masked" text,
	"bank_account_encrypted" text,
	"ifsc" text,
	"status" "partner_status" DEFAULT 'invited' NOT NULL,
	"tier" text,
	"manager_user_id" uuid,
	"onboarded_at" timestamp with time zone,
	"portal_enabled" boolean DEFAULT false NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "ad_spend" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"platform" text NOT NULL,
	"campaign_id" uuid,
	"external_campaign_id" text,
	"date" date NOT NULL,
	"spend_paise" bigint NOT NULL,
	"impressions" integer,
	"clicks" integer,
	"platform_leads" integer,
	"source" text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audience_syncs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"segment_id" uuid NOT NULL,
	"platform" "ad_platform" NOT NULL,
	"external_audience_id" text,
	"status" "sync_status" DEFAULT 'pending' NOT NULL,
	"last_synced_at" timestamp with time zone,
	"uploaded_count" integer,
	"matched_count" integer,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "budget_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"campaign_id" uuid,
	"amount_paise" bigint NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"justification" text,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"approval_request_id" uuid,
	"requested_by" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversion_events" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"platform" "ad_platform" NOT NULL,
	"event_name" text NOT NULL,
	"lead_id" uuid NOT NULL,
	"deal_id" uuid,
	"value_paise" bigint,
	"event_time" timestamp with time zone NOT NULL,
	"external_event_id" text NOT NULL,
	"status" "conversion_status" DEFAULT 'pending' NOT NULL,
	"payload" jsonb NOT NULL,
	"sent_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "feedback_responses" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "feedback_kind" NOT NULL,
	"contact_id" uuid NOT NULL,
	"lead_id" uuid,
	"deal_id" uuid,
	"visit_id" uuid,
	"score" smallint,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"comment" text,
	"submitted_at" timestamp with time zone,
	"token" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"referrer_contact_id" uuid NOT NULL,
	"referred_lead_id" uuid,
	"code" text NOT NULL,
	"reward_status" text DEFAULT 'none' NOT NULL,
	"reward_paise" bigint
);
--> statement-breakpoint
CREATE TABLE "segment_members" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"segment_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"lead_id" uuid
);
--> statement-breakpoint
CREATE TABLE "segments" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"entity" text DEFAULT 'leads' NOT NULL,
	"definition" jsonb NOT NULL,
	"is_dynamic" boolean DEFAULT true NOT NULL,
	"member_count" integer DEFAULT 0 NOT NULL,
	"last_computed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workflow_run_steps" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"run_id" uuid NOT NULL,
	"node_id" text NOT NULL,
	"status" "run_status" NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workflow_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"workflow_id" uuid NOT NULL,
	"workflow_version" integer NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"current_node_id" text,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"next_wake_at" timestamp with time zone,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "workflows" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"description" text,
	"status" "workflow_status" DEFAULT 'draft' NOT NULL,
	"trigger" "workflow_trigger" NOT NULL,
	"trigger_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"graph" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"allow_auto_send" boolean DEFAULT false NOT NULL,
	"rate_limit" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "area_guides" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"micro_market_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"intro" text,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"faqs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hero_media_id" uuid,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"last_reviewed_at" timestamp with time zone,
	"seo" jsonb
);
--> statement-breakpoint
CREATE TABLE "blocks" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"props" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_global" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "post_kind" NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"parent_id" uuid
);
--> statement-breakpoint
CREATE TABLE "form_submissions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"form_id" uuid NOT NULL,
	"data" jsonb NOT NULL,
	"lead_id" uuid,
	"contact_id" uuid,
	"page_url" text,
	"utm" jsonb,
	"ip_hash" text,
	"ip" "inet",
	"user_agent" text,
	"consent_given" boolean DEFAULT false NOT NULL,
	"spam_score" smallint
);
--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"routing" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"consent_text" text NOT NULL,
	"consent_version" text DEFAULT 'v1' NOT NULL,
	"success_message" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"folder_id" uuid,
	"kind" "media_kind" NOT NULL,
	"bucket" text NOT NULL,
	"storage_key" text NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"original_name" text,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"duration_seconds" integer,
	"checksum" text,
	"alt" text,
	"caption" text,
	"ai_caption" text,
	"ai_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"blur_data_url" text,
	"watermarked_key" text,
	"exif_stripped" boolean DEFAULT false NOT NULL,
	"variants" jsonb
);
--> statement-breakpoint
CREATE TABLE "media_folders" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"parent_id" uuid
);
--> statement-breakpoint
CREATE TABLE "menus" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"page_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"blocks" jsonb NOT NULL,
	"seo" jsonb,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "page_kind" DEFAULT 'landing' NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"draft_blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"published_version_id" uuid,
	"scheduled_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"seo" jsonb
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "post_kind" NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text,
	"body" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"body_text" text,
	"cover_media_id" uuid,
	"author_user_id" uuid,
	"category_id" uuid,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"locale" text DEFAULT 'en' NOT NULL,
	"reading_minutes" smallint,
	"related_listing_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"related_micro_market_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"faqs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seo" jsonb,
	"search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce(title,'')), 'A') || setweight(to_tsvector('english', coalesce(body_text,'')), 'C')) STORED
);
--> statement-breakpoint
CREATE TABLE "redirects" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"from_path" text NOT NULL,
	"to_path" text NOT NULL,
	"status_code" smallint DEFAULT 301 NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_auto" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"contact_id" uuid NOT NULL,
	"deal_id" uuid,
	"channel" text DEFAULT 'whatsapp' NOT NULL,
	"link" text NOT NULL,
	"sent_at" timestamp with time zone,
	"clicked_at" timestamp with time zone,
	"status" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"source" "review_source" NOT NULL,
	"external_id" text,
	"author_name" text NOT NULL,
	"rating" smallint NOT NULL,
	"body" text,
	"reviewed_at" timestamp with time zone NOT NULL,
	"reply" text,
	"reply_draft" text,
	"replied_at" timestamp with time zone,
	"is_published" boolean DEFAULT false NOT NULL,
	"contact_id" uuid,
	"deal_id" uuid
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "achievements" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"badge_key" text NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"meta" jsonb
);
--> statement-breakpoint
CREATE TABLE "dashboards" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"role_key" text,
	"owner_user_id" uuid,
	"is_default" boolean DEFAULT false NOT NULL,
	"layout" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_stats" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"micro_market_id" uuid,
	"building_id" uuid,
	"month" date NOT NULL,
	"segment" text NOT NULL,
	"bhk" numeric(3, 1),
	"metric" text NOT NULL,
	"value" numeric(16, 2) NOT NULL,
	"sample_size" integer NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_schedules" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"report_id" uuid NOT NULL,
	"cron" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"channels" text[] NOT NULL,
	"recipient_user_ids" uuid[] NOT NULL,
	"format" text DEFAULT 'pdf' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone,
	"next_run_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"key" text,
	"name" text NOT NULL,
	"description" text,
	"object" text NOT NULL,
	"definition" jsonb NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"owner_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "targets" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid,
	"team_id" uuid,
	"metric" "target_metric" NOT NULL,
	"period" "target_period" NOT NULL,
	"period_start" date NOT NULL,
	"value" numeric(16, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "widgets" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"dashboard_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"report_id" uuid,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_outputs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"kind" "ai_output_kind" NOT NULL,
	"subject_type" "subject_type",
	"subject_id" uuid,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"output" jsonb NOT NULL,
	"status" "ai_output_status" DEFAULT 'draft' NOT NULL,
	"accepted_by" uuid,
	"tokens_in" integer,
	"tokens_out" integer,
	"cost_paise" bigint,
	"latency_ms" integer
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"entity" text NOT NULL,
	"file_media_id" uuid,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "sync_status" DEFAULT 'pending' NOT NULL,
	"total_rows" integer,
	"processed_rows" integer DEFAULT 0 NOT NULL,
	"created_rows" integer DEFAULT 0 NOT NULL,
	"updated_rows" integer DEFAULT 0 NOT NULL,
	"error_rows" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbound_endpoints" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"provider" text,
	"source_id" uuid,
	"campaign_id" uuid,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"secret_encrypted" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbound_events" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"endpoint_id" uuid,
	"domain" "integration_domain" NOT NULL,
	"provider" text NOT NULL,
	"event_type" text NOT NULL,
	"idempotency_key" text,
	"payload" jsonb NOT NULL,
	"status" "inbound_status" DEFAULT 'received' NOT NULL,
	"error" text,
	"result_ref" jsonb,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "integration_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"domain" "integration_domain" NOT NULL,
	"provider" text NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"status" "integration_status" DEFAULT 'connected' NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"credentials_encrypted" text,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"connected_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"channels" "reminder_channel"[] NOT NULL,
	"quiet_hours" jsonb
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"entity_type" text,
	"entity_id" uuid,
	"url" text,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"module" text NOT NULL,
	"name" text NOT NULL,
	"owner_user_id" uuid,
	"is_shared" boolean DEFAULT false NOT NULL,
	"is_team_default" boolean DEFAULT false NOT NULL,
	"layout" text DEFAULT 'table' NOT NULL,
	"definition" jsonb NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"integration_account_id" uuid,
	"kind" text NOT NULL,
	"status" "sync_status" NOT NULL,
	"records" integer,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"webhook_id" uuid NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "delivery_status" DEFAULT 'pending' NOT NULL,
	"response_code" smallint,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone,
	"delivered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"secret_encrypted" text NOT NULL,
	"events" text[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"last_success_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_definitions" ADD CONSTRAINT "custom_field_definitions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_permissions" ADD CONSTRAINT "field_permissions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_permissions" ADD CONSTRAINT "field_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisation_domains" ADD CONSTRAINT "organisation_domains_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_credentials" ADD CONSTRAINT "user_credentials_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_credentials" ADD CONSTRAINT "user_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_merges" ADD CONSTRAINT "contact_merges_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_merges" ADD CONSTRAINT "contact_merges_primary_contact_id_contacts_id_fk" FOREIGN KEY ("primary_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_relations" ADD CONSTRAINT "contact_relations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_relations" ADD CONSTRAINT "contact_relations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_relations" ADD CONSTRAINT "contact_relations_related_contact_id_contacts_id_fk" FOREIGN KEY ("related_contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dpdp_requests" ADD CONSTRAINT "dpdp_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dpdp_requests" ADD CONSTRAINT "dpdp_requests_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_users" ADD CONSTRAINT "portal_users_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_users" ADD CONSTRAINT "portal_users_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppression_list" ADD CONSTRAINT "suppression_list_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taggings" ADD CONSTRAINT "taggings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taggings" ADD CONSTRAINT "taggings_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_log" ADD CONSTRAINT "assignment_log_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_log" ADD CONSTRAINT "assignment_log_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_log" ADD CONSTRAINT "assignment_log_rule_id_routing_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."routing_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_channels" ADD CONSTRAINT "campaign_channels_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_channels" ADD CONSTRAINT "campaign_channels_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_channels" ADD CONSTRAINT "campaign_channels_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_collaborators" ADD CONSTRAINT "lead_collaborators_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_collaborators" ADD CONSTRAINT "lead_collaborators_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_collaborators" ADD CONSTRAINT "lead_collaborators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_enquiries" ADD CONSTRAINT "lead_enquiries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD CONSTRAINT "lead_sources_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD CONSTRAINT "lead_sources_parent_id_lead_sources_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_pipeline_id_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_presales_user_id_users_id_fk" FOREIGN KEY ("presales_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_referred_by_contact_id_contacts_id_fk" FOREIGN KEY ("referred_by_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_lost_reason_id_lost_reasons_id_fk" FOREIGN KEY ("lost_reason_id") REFERENCES "public"."lost_reasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lost_reasons" ADD CONSTRAINT "lost_reasons_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_rules" ADD CONSTRAINT "routing_rules_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_rules" ADD CONSTRAINT "routing_rules_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_rules" ADD CONSTRAINT "routing_rules_target_team_id_teams_id_fk" FOREIGN KEY ("target_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_rules" ADD CONSTRAINT "routing_rules_fallback_user_id_users_id_fk" FOREIGN KEY ("fallback_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_state" ADD CONSTRAINT "routing_state_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_state" ADD CONSTRAINT "routing_state_rule_id_routing_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."routing_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_short_codes" ADD CONSTRAINT "sms_short_codes_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_short_codes" ADD CONSTRAINT "sms_short_codes_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_history" ADD CONSTRAINT "stage_history_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_history" ADD CONSTRAINT "stage_history_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_history" ADD CONSTRAINT "stage_history_from_stage_id_stages_id_fk" FOREIGN KEY ("from_stage_id") REFERENCES "public"."stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_history" ADD CONSTRAINT "stage_history_to_stage_id_stages_id_fk" FOREIGN KEY ("to_stage_id") REFERENCES "public"."stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stages" ADD CONSTRAINT "stages_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stages" ADD CONSTRAINT "stages_pipeline_id_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_emails" ADD CONSTRAINT "tracking_emails_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_emails" ADD CONSTRAINT "tracking_emails_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_emails" ADD CONSTRAINT "tracking_emails_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_numbers" ADD CONSTRAINT "tracking_numbers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_numbers" ADD CONSTRAINT "tracking_numbers_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_numbers" ADD CONSTRAINT "tracking_numbers_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utm_touches" ADD CONSTRAINT "utm_touches_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utm_touches" ADD CONSTRAINT "utm_touches_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utm_touches" ADD CONSTRAINT "utm_touches_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_broadcast_id_broadcasts_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."broadcasts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_template_id_message_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_queue_id_call_queues_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."call_queues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_items" ADD CONSTRAINT "call_queue_items_last_disposition_id_dispositions_id_fk" FOREIGN KEY ("last_disposition_id") REFERENCES "public"."dispositions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_members" ADD CONSTRAINT "call_queue_members_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_members" ADD CONSTRAINT "call_queue_members_queue_id_call_queues_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."call_queues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queue_members" ADD CONSTRAINT "call_queue_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queues" ADD CONSTRAINT "call_queues_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queues" ADD CONSTRAINT "call_queues_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_queues" ADD CONSTRAINT "call_queues_script_id_call_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."call_scripts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_recordings" ADD CONSTRAINT "call_recordings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_recordings" ADD CONSTRAINT "call_recordings_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_recordings" ADD CONSTRAINT "call_recordings_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_scripts" ADD CONSTRAINT "call_scripts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_scripts" ADD CONSTRAINT "call_scripts_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_tracking_number_id_tracking_numbers_id_fk" FOREIGN KEY ("tracking_number_id") REFERENCES "public"."tracking_numbers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_queue_id_call_queues_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."call_queues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_queue_item_id_call_queue_items_id_fk" FOREIGN KEY ("queue_item_id") REFERENCES "public"."call_queue_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_disposition_id_dispositions_id_fk" FOREIGN KEY ("disposition_id") REFERENCES "public"."dispositions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canned_replies" ADD CONSTRAINT "canned_replies_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispositions" ADD CONSTRAINT "dispositions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_template_id_message_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_template_id_message_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_broadcast_id_broadcasts_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."broadcasts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_tracked_link_id_tracked_links_id_fk" FOREIGN KEY ("tracked_link_id") REFERENCES "public"."tracked_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_scorecards" ADD CONSTRAINT "qa_scorecards_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_scorecards" ADD CONSTRAINT "qa_scorecards_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_scorecards" ADD CONSTRAINT "qa_scorecards_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_link_events" ADD CONSTRAINT "tracked_link_events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_link_events" ADD CONSTRAINT "tracked_link_events_link_id_tracked_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."tracked_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_shared_by_users_id_fk" FOREIGN KEY ("shared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_recording_id_call_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."call_recordings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_feedback" ADD CONSTRAINT "visit_feedback_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_feedback" ADD CONSTRAINT "visit_feedback_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_feedback" ADD CONSTRAINT "visit_feedback_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_listings" ADD CONSTRAINT "visit_listings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_listings" ADD CONSTRAINT "visit_listings_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_listings" ADD CONSTRAINT "visit_listings_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_listings" ADD CONSTRAINT "visit_listings_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_check_in_photo_media_id_media_id_fk" FOREIGN KEY ("check_in_photo_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amenities" ADD CONSTRAINT "amenities_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_micro_market_id_micro_markets_id_fk" FOREIGN KEY ("micro_market_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_developer_id_developers_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_tower_id_towers_id_fk" FOREIGN KEY ("tower_id") REFERENCES "public"."towers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_proof_media_id_media_id_fk" FOREIGN KEY ("proof_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developers" ADD CONSTRAINT "developers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "developers" ADD CONSTRAINT "developers_logo_media_id_media_id_fk" FOREIGN KEY ("logo_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floors" ADD CONSTRAINT "floors_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floors" ADD CONSTRAINT "floors_tower_id_towers_id_fk" FOREIGN KEY ("tower_id") REFERENCES "public"."towers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_documents" ADD CONSTRAINT "listing_documents_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_documents" ADD CONSTRAINT "listing_documents_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_documents" ADD CONSTRAINT "listing_documents_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_documents" ADD CONSTRAINT "listing_documents_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_documents" ADD CONSTRAINT "listing_documents_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_publications" ADD CONSTRAINT "listing_publications_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_publications" ADD CONSTRAINT "listing_publications_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_mandate_id_mandates_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."mandates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_micro_market_id_micro_markets_id_fk" FOREIGN KEY ("micro_market_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_owner_contact_id_contacts_id_fk" FOREIGN KEY ("owner_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_agreement_media_id_media_id_fk" FOREIGN KEY ("agreement_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "micro_markets" ADD CONSTRAINT "micro_markets_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "micro_markets" ADD CONSTRAINT "micro_markets_parent_id_micro_markets_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_plan_stages" ADD CONSTRAINT "payment_plan_stages_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_plan_stages" ADD CONSTRAINT "payment_plan_stages_plan_id_payment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."payment_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_plan_stages" ADD CONSTRAINT "payment_plan_stages_milestone_id_construction_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."construction_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_schemes" ADD CONSTRAINT "pricing_schemes_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_schemes" ADD CONSTRAINT "pricing_schemes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_developer_id_developers_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."developers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_micro_market_id_micro_markets_id_fk" FOREIGN KEY ("micro_market_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_rera_qr_media_id_media_id_fk" FOREIGN KEY ("rera_qr_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_brochure_media_id_media_id_fk" FOREIGN KEY ("brochure_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_micro_market_id_micro_markets_id_fk" FOREIGN KEY ("micro_market_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_owners" ADD CONSTRAINT "property_owners_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_owners" ADD CONSTRAINT "property_owners_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_owners" ADD CONSTRAINT "property_owners_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "towers" ADD CONSTRAINT "towers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "towers" ADD CONSTRAINT "towers_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "towers" ADD CONSTRAINT "towers_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_holds" ADD CONSTRAINT "unit_holds_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_holds" ADD CONSTRAINT "unit_holds_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_holds" ADD CONSTRAINT "unit_holds_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_holds" ADD CONSTRAINT "unit_holds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_tower_id_towers_id_fk" FOREIGN KEY ("tower_id") REFERENCES "public"."towers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_floor_id_floors_id_fk" FOREIGN KEY ("floor_id") REFERENCES "public"."floors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_pricing_scheme_id_pricing_schemes_id_fk" FOREIGN KEY ("pricing_scheme_id") REFERENCES "public"."pricing_schemes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_hold_by_user_id_users_id_fk" FOREIGN KEY ("hold_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_hold_lead_id_leads_id_fk" FOREIGN KEY ("hold_lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_saved_search_id_saved_searches_id_fk" FOREIGN KEY ("saved_search_id") REFERENCES "public"."saved_searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_shared_by_users_id_fk" FOREIGN KEY ("shared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposit_ledger_entries" ADD CONSTRAINT "deposit_ledger_entries_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposit_ledger_entries" ADD CONSTRAINT "deposit_ledger_entries_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposit_ledger_entries" ADD CONSTRAINT "deposit_ledger_entries_proof_media_id_media_id_fk" FOREIGN KEY ("proof_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_inspector_user_id_users_id_fk" FOREIGN KEY ("inspector_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_report_media_id_media_id_fk" FOREIGN KEY ("report_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_movements" ADD CONSTRAINT "key_movements_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_movements" ADD CONSTRAINT "key_movements_key_id_property_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."property_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_movements" ADD CONSTRAINT "key_movements_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_movements" ADD CONSTRAINT "key_movements_to_contact_id_contacts_id_fk" FOREIGN KEY ("to_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_movements" ADD CONSTRAINT "key_movements_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_parties" ADD CONSTRAINT "lease_parties_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_parties" ADD CONSTRAINT "lease_parties_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_parties" ADD CONSTRAINT "lease_parties_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_agreement_media_id_media_id_fk" FOREIGN KEY ("agreement_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_raised_by_contact_id_contacts_id_fk" FOREIGN KEY ("raised_by_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_vendor_contact_id_contacts_id_fk" FOREIGN KEY ("vendor_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_keys" ADD CONSTRAINT "property_keys_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_keys" ADD CONSTRAINT "property_keys_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_keys" ADD CONSTRAINT "property_keys_holder_user_id_users_id_fk" FOREIGN KEY ("holder_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_keys" ADD CONSTRAINT "property_keys_holder_contact_id_contacts_id_fk" FOREIGN KEY ("holder_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rent_schedules" ADD CONSTRAINT "rent_schedules_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rent_schedules" ADD CONSTRAINT "rent_schedules_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_applicants" ADD CONSTRAINT "booking_applicants_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_applicants" ADD CONSTRAINT "booking_applicants_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_applicants" ADD CONSTRAINT "booking_applicants_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_channel_partner_id_partners_id_fk" FOREIGN KEY ("channel_partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cost_sheet_id_cost_sheets_id_fk" FOREIGN KEY ("cost_sheet_id") REFERENCES "public"."cost_sheets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_payment_plan_id_payment_plans_id_fk" FOREIGN KEY ("payment_plan_id") REFERENCES "public"."payment_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_rule_id_commission_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."commission_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_pricing_scheme_id_pricing_schemes_id_fk" FOREIGN KEY ("pricing_scheme_id") REFERENCES "public"."pricing_schemes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_payment_plan_id_payment_plans_id_fk" FOREIGN KEY ("payment_plan_id") REFERENCES "public"."payment_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_sheets" ADD CONSTRAINT "cost_sheets_pdf_media_id_media_id_fk" FOREIGN KEY ("pdf_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_participants" ADD CONSTRAINT "deal_participants_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_participants" ADD CONSTRAINT "deal_participants_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_participants" ADD CONSTRAINT "deal_participants_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_participants" ADD CONSTRAINT "deal_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_participants" ADD CONSTRAINT "deal_participants_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pipeline_id_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_primary_contact_id_contacts_id_fk" FOREIGN KEY ("primary_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_contact_id_contacts_id_fk" FOREIGN KEY ("owner_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_co_broker_partner_id_partners_id_fk" FOREIGN KEY ("co_broker_partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_channel_partner_id_partners_id_fk" FOREIGN KEY ("channel_partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_lost_reason_id_lost_reasons_id_fk" FOREIGN KEY ("lost_reason_id") REFERENCES "public"."lost_reasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_plan_stage_id_payment_plan_stages_id_fk" FOREIGN KEY ("plan_stage_id") REFERENCES "public"."payment_plan_stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_milestone_id_construction_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."construction_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_pdf_media_id_media_id_fk" FOREIGN KEY ("pdf_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_receipt_media_id_media_id_fk" FOREIGN KEY ("receipt_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_bill_to_contact_id_contacts_id_fk" FOREIGN KEY ("bill_to_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_bill_to_partner_id_partners_id_fk" FOREIGN KEY ("bill_to_partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_from_partner_id_partners_id_fk" FOREIGN KEY ("from_partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_pdf_media_id_media_id_fk" FOREIGN KEY ("pdf_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_lease_id_leases_id_fk" FOREIGN KEY ("lease_id") REFERENCES "public"."leases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_demand_id_demands_id_fk" FOREIGN KEY ("demand_id") REFERENCES "public"."demands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_pdf_media_id_media_id_fk" FOREIGN KEY ("pdf_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_brokerage_slabs" ADD CONSTRAINT "partner_brokerage_slabs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_brokerage_slabs" ADD CONSTRAINT "partner_brokerage_slabs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_listing_shares" ADD CONSTRAINT "partner_listing_shares_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_listing_shares" ADD CONSTRAINT "partner_listing_shares_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_listing_shares" ADD CONSTRAINT "partner_listing_shares_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_registrations" ADD CONSTRAINT "partner_registrations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_spend" ADD CONSTRAINT "ad_spend_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_spend" ADD CONSTRAINT "ad_spend_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audience_syncs" ADD CONSTRAINT "audience_syncs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audience_syncs" ADD CONSTRAINT "audience_syncs_segment_id_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."segments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_approval_request_id_approval_requests_id_fk" FOREIGN KEY ("approval_request_id") REFERENCES "public"."approval_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversion_events" ADD CONSTRAINT "conversion_events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversion_events" ADD CONSTRAINT "conversion_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_responses" ADD CONSTRAINT "feedback_responses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_responses" ADD CONSTRAINT "feedback_responses_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_responses" ADD CONSTRAINT "feedback_responses_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_contact_id_contacts_id_fk" FOREIGN KEY ("referrer_contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referred_lead_id_leads_id_fk" FOREIGN KEY ("referred_lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_segment_id_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."segments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segments" ADD CONSTRAINT "segments_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_run_steps" ADD CONSTRAINT "workflow_run_steps_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_run_steps" ADD CONSTRAINT "workflow_run_steps_run_id_workflow_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."workflow_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "area_guides" ADD CONSTRAINT "area_guides_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "area_guides" ADD CONSTRAINT "area_guides_hero_media_id_media_id_fk" FOREIGN KEY ("hero_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_folder_id_media_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."media_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_folders" ADD CONSTRAINT "media_folders_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_folders" ADD CONSTRAINT "media_folders_parent_id_media_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."media_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_cover_media_id_media_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redirects" ADD CONSTRAINT "redirects_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_stats" ADD CONSTRAINT "market_stats_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_stats" ADD CONSTRAINT "market_stats_micro_market_id_micro_markets_id_fk" FOREIGN KEY ("micro_market_id") REFERENCES "public"."micro_markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_stats" ADD CONSTRAINT "market_stats_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_endpoints" ADD CONSTRAINT "inbound_endpoints_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_endpoints" ADD CONSTRAINT "inbound_endpoints_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_endpoints" ADD CONSTRAINT "inbound_endpoints_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_endpoint_id_inbound_endpoints_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."inbound_endpoints"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_accounts" ADD CONSTRAINT "integration_accounts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_accounts" ADD CONSTRAINT "integration_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_logs" ADD CONSTRAINT "sync_logs_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_logs" ADD CONSTRAINT "sync_logs_integration_account_id_integration_accounts_id_fk" FOREIGN KEY ("integration_account_id") REFERENCES "public"."integration_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_id_webhooks_id_fk" FOREIGN KEY ("webhook_id") REFERENCES "public"."webhooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organisations_slug_uq" ON "organisations" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_prefix_index" ON "api_keys" USING btree ("prefix");--> statement-breakpoint
CREATE INDEX "approval_requests_organisation_id_status_approver_id_index" ON "approval_requests" USING btree ("organisation_id","status","approver_id");--> statement-breakpoint
CREATE INDEX "approval_requests_organisation_id_entity_type_entity_id_index" ON "approval_requests" USING btree ("organisation_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_organisation_id_entity_type_entity_id_created_at_index" ON "audit_logs" USING btree ("organisation_id","entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_organisation_id_actor_id_created_at_index" ON "audit_logs" USING btree ("organisation_id","actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_organisation_id_action_created_at_index" ON "audit_logs" USING btree ("organisation_id","action","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "branches_organisation_id_code_index" ON "branches" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "custom_field_definitions_organisation_id_entity_key_index" ON "custom_field_definitions" USING btree ("organisation_id","entity","key");--> statement-breakpoint
CREATE UNIQUE INDEX "field_permissions_role_id_entity_field_index" ON "field_permissions" USING btree ("role_id","entity","field");--> statement-breakpoint
CREATE INDEX "holidays_organisation_id_date_index" ON "holidays" USING btree ("organisation_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "organisation_domains_domain_index" ON "organisation_domains" USING btree ("domain") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "otp_challenges_organisation_id_phone_purpose_index" ON "otp_challenges" USING btree ("organisation_id","phone","purpose");--> statement-breakpoint
CREATE UNIQUE INDEX "role_permissions_role_id_module_action_index" ON "role_permissions" USING btree ("role_id","module","action");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_organisation_id_key_index" ON "roles" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_team_id_user_id_index" ON "team_members" USING btree ("team_id","user_id");--> statement-breakpoint
CREATE INDEX "team_members_organisation_id_user_id_index" ON "team_members" USING btree ("organisation_id","user_id");--> statement-breakpoint
CREATE INDEX "teams_organisation_id_branch_id_index" ON "teams" USING btree ("organisation_id","branch_id");--> statement-breakpoint
CREATE INDEX "user_sessions_organisation_id_user_id_index" ON "user_sessions" USING btree ("organisation_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_sessions_token_hash_index" ON "user_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "users_organisation_id_email_index" ON "users" USING btree ("organisation_id","email") WHERE deleted_at is null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_auth_user_id_index" ON "users" USING btree ("auth_user_id");--> statement-breakpoint
CREATE INDEX "users_organisation_id_role_id_index" ON "users" USING btree ("organisation_id","role_id");--> statement-breakpoint
CREATE INDEX "users_organisation_id_manager_id_index" ON "users" USING btree ("organisation_id","manager_id");--> statement-breakpoint
CREATE INDEX "users_organisation_id_availability_is_active_index" ON "users" USING btree ("organisation_id","availability","is_active");--> statement-breakpoint
CREATE INDEX "contact_consents_organisation_id_contact_id_purpose_captured_at_index" ON "contact_consents" USING btree ("organisation_id","contact_id","purpose","captured_at");--> statement-breakpoint
CREATE INDEX "contact_merges_organisation_id_primary_contact_id_index" ON "contact_merges" USING btree ("organisation_id","primary_contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_relations_contact_id_related_contact_id_relation_index" ON "contact_relations" USING btree ("contact_id","related_contact_id","relation");--> statement-breakpoint
CREATE INDEX "contacts_organisation_id_phone_normalized_index" ON "contacts" USING btree ("organisation_id","phone_normalized") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "contacts_organisation_id_primary_email_index" ON "contacts" USING btree ("organisation_id","primary_email") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "contacts_phone_normalized_index" ON "contacts" USING gin ("phone_normalized" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "contacts_full_name_index" ON "contacts" USING gin ("full_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "contacts_search_index" ON "contacts" USING gin ("search");--> statement-breakpoint
CREATE INDEX "contacts_roles_index" ON "contacts" USING gin ("roles");--> statement-breakpoint
CREATE INDEX "contacts_organisation_id_owner_user_id_index" ON "contacts" USING btree ("organisation_id","owner_user_id");--> statement-breakpoint
CREATE INDEX "contacts_organisation_id_created_at_index" ON "contacts" USING btree ("organisation_id","created_at");--> statement-breakpoint
CREATE INDEX "dpdp_requests_organisation_id_status_index" ON "dpdp_requests" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "portal_users_organisation_id_phone_kind_index" ON "portal_users" USING btree ("organisation_id","phone","kind") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "portal_users_organisation_id_contact_id_index" ON "portal_users" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppression_list_organisation_id_value_channel_index" ON "suppression_list" USING btree ("organisation_id","value","channel") WHERE deleted_at is null;--> statement-breakpoint
CREATE UNIQUE INDEX "taggings_tag_id_entity_type_entity_id_index" ON "taggings" USING btree ("tag_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "taggings_organisation_id_entity_type_entity_id_index" ON "taggings" USING btree ("organisation_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_organisation_id_name_index" ON "tags" USING btree ("organisation_id","name") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "assignment_log_organisation_id_lead_id_created_at_index" ON "assignment_log" USING btree ("organisation_id","lead_id","created_at");--> statement-breakpoint
CREATE INDEX "assignment_log_organisation_id_to_user_id_created_at_index" ON "assignment_log" USING btree ("organisation_id","to_user_id","created_at");--> statement-breakpoint
CREATE INDEX "campaign_channels_organisation_id_campaign_id_index" ON "campaign_channels" USING btree ("organisation_id","campaign_id");--> statement-breakpoint
CREATE INDEX "campaign_channels_organisation_id_external_ref_index" ON "campaign_channels" USING btree ("organisation_id","external_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "campaigns_organisation_id_code_index" ON "campaigns" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "campaigns_organisation_id_status_index" ON "campaigns" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_collaborators_lead_id_user_id_index" ON "lead_collaborators" USING btree ("lead_id","user_id");--> statement-breakpoint
CREATE INDEX "lead_collaborators_organisation_id_user_id_index" ON "lead_collaborators" USING btree ("organisation_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_enquiries_organisation_id_source_id_external_id_index" ON "lead_enquiries" USING btree ("organisation_id","source_id","external_id");--> statement-breakpoint
CREATE INDEX "lead_enquiries_organisation_id_lead_id_received_at_index" ON "lead_enquiries" USING btree ("organisation_id","lead_id","received_at");--> statement-breakpoint
CREATE INDEX "lead_enquiries_organisation_id_received_at_index" ON "lead_enquiries" USING btree ("organisation_id","received_at");--> statement-breakpoint
CREATE INDEX "lead_scores_organisation_id_lead_id_created_at_index" ON "lead_scores" USING btree ("organisation_id","lead_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_sources_organisation_id_key_index" ON "lead_sources" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_organisation_id_code_index" ON "leads" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "leads_organisation_id_stage_id_updated_at_index" ON "leads" USING btree ("organisation_id","stage_id","updated_at") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_organisation_id_owner_user_id_status_index" ON "leads" USING btree ("organisation_id","owner_user_id","status") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_organisation_id_status_created_at_index" ON "leads" USING btree ("organisation_id","status","created_at") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_organisation_id_source_id_created_at_index" ON "leads" USING btree ("organisation_id","source_id","created_at");--> statement-breakpoint
CREATE INDEX "leads_organisation_id_campaign_id_index" ON "leads" USING btree ("organisation_id","campaign_id");--> statement-breakpoint
CREATE INDEX "leads_organisation_id_next_follow_up_at_index" ON "leads" USING btree ("organisation_id","next_follow_up_at") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_organisation_id_temperature_index" ON "leads" USING btree ("organisation_id","temperature") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_organisation_id_contact_id_index" ON "leads" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE INDEX "leads_orphan_idx" ON "leads" USING btree ("organisation_id","created_at") WHERE owner_user_id is null and deleted_at is null;--> statement-breakpoint
CREATE INDEX "leads_sla_idx" ON "leads" USING btree ("sla_due_at") WHERE sla_due_at is not null and first_contacted_at is null;--> statement-breakpoint
CREATE INDEX "leads_micro_market_ids_index" ON "leads" USING gin ("micro_market_ids");--> statement-breakpoint
CREATE INDEX "pipelines_organisation_id_deal_type_index" ON "pipelines" USING btree ("organisation_id","deal_type");--> statement-breakpoint
CREATE INDEX "routing_rules_organisation_id_is_active_priority_index" ON "routing_rules" USING btree ("organisation_id","is_active","priority");--> statement-breakpoint
CREATE UNIQUE INDEX "routing_state_rule_id_index" ON "routing_state" USING btree ("rule_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sms_short_codes_short_code_keyword_index" ON "sms_short_codes" USING btree ("short_code","keyword") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "stage_history_organisation_id_lead_id_created_at_index" ON "stage_history" USING btree ("organisation_id","lead_id","created_at");--> statement-breakpoint
CREATE INDEX "stage_history_organisation_id_to_stage_id_created_at_index" ON "stage_history" USING btree ("organisation_id","to_stage_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stages_pipeline_id_key_index" ON "stages" USING btree ("pipeline_id","key");--> statement-breakpoint
CREATE INDEX "stages_organisation_id_pipeline_id_position_index" ON "stages" USING btree ("organisation_id","pipeline_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "tracking_emails_address_index" ON "tracking_emails" USING btree ("address") WHERE deleted_at is null;--> statement-breakpoint
CREATE UNIQUE INDEX "tracking_numbers_number_index" ON "tracking_numbers" USING btree ("number") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "utm_touches_organisation_id_lead_id_index" ON "utm_touches" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE INDEX "utm_touches_organisation_id_utm_campaign_index" ON "utm_touches" USING btree ("organisation_id","utm_campaign");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_lead_id_occurred_at_index" ON "activities" USING btree ("organisation_id","lead_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_contact_id_occurred_at_index" ON "activities" USING btree ("organisation_id","contact_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_listing_id_occurred_at_index" ON "activities" USING btree ("organisation_id","listing_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_deal_id_occurred_at_index" ON "activities" USING btree ("organisation_id","deal_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_lease_id_occurred_at_index" ON "activities" USING btree ("organisation_id","lease_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_subject_type_subject_id_occurred_at_index" ON "activities" USING btree ("organisation_id","subject_type","subject_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_type_occurred_at_index" ON "activities" USING btree ("organisation_id","type","occurred_at");--> statement-breakpoint
CREATE INDEX "activities_organisation_id_actor_user_id_occurred_at_index" ON "activities" USING btree ("organisation_id","actor_user_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "broadcast_recipients_broadcast_id_contact_id_index" ON "broadcast_recipients" USING btree ("broadcast_id","contact_id");--> statement-breakpoint
CREATE INDEX "broadcast_recipients_organisation_id_broadcast_id_status_index" ON "broadcast_recipients" USING btree ("organisation_id","broadcast_id","status");--> statement-breakpoint
CREATE INDEX "broadcasts_organisation_id_status_scheduled_at_index" ON "broadcasts" USING btree ("organisation_id","status","scheduled_at");--> statement-breakpoint
CREATE INDEX "call_queue_items_organisation_id_queue_id_status_priority_next_attempt_at_index" ON "call_queue_items" USING btree ("organisation_id","queue_id","status","priority","next_attempt_at");--> statement-breakpoint
CREATE INDEX "call_queue_items_organisation_id_assigned_user_id_status_index" ON "call_queue_items" USING btree ("organisation_id","assigned_user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "call_queue_members_queue_id_user_id_index" ON "call_queue_members" USING btree ("queue_id","user_id");--> statement-breakpoint
CREATE INDEX "call_queues_organisation_id_status_index" ON "call_queues" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE INDEX "call_recordings_organisation_id_call_id_index" ON "call_recordings" USING btree ("organisation_id","call_id");--> statement-breakpoint
CREATE INDEX "call_scripts_organisation_id_campaign_id_index" ON "call_scripts" USING btree ("organisation_id","campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calls_provider_provider_call_id_index" ON "calls" USING btree ("provider","provider_call_id");--> statement-breakpoint
CREATE INDEX "calls_organisation_id_user_id_started_at_index" ON "calls" USING btree ("organisation_id","user_id","started_at");--> statement-breakpoint
CREATE INDEX "calls_organisation_id_lead_id_started_at_index" ON "calls" USING btree ("organisation_id","lead_id","started_at");--> statement-breakpoint
CREATE INDEX "calls_organisation_id_status_started_at_index" ON "calls" USING btree ("organisation_id","status","started_at");--> statement-breakpoint
CREATE INDEX "calls_organisation_id_queue_id_index" ON "calls" USING btree ("organisation_id","queue_id");--> statement-breakpoint
CREATE INDEX "canned_replies_organisation_id_shortcut_index" ON "canned_replies" USING btree ("organisation_id","shortcut");--> statement-breakpoint
CREATE INDEX "conversations_organisation_id_assigned_user_id_status_last_message_at_index" ON "conversations" USING btree ("organisation_id","assigned_user_id","status","last_message_at");--> statement-breakpoint
CREATE INDEX "conversations_organisation_id_status_last_message_at_index" ON "conversations" USING btree ("organisation_id","status","last_message_at");--> statement-breakpoint
CREATE INDEX "conversations_organisation_id_contact_id_index" ON "conversations" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_organisation_id_channel_channel_address_index" ON "conversations" USING btree ("organisation_id","channel","channel_address");--> statement-breakpoint
CREATE UNIQUE INDEX "dispositions_organisation_id_key_index" ON "dispositions" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE INDEX "email_campaigns_organisation_id_status_index" ON "email_campaigns" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "message_templates_organisation_id_channel_name_language_index" ON "message_templates" USING btree ("organisation_id","channel","name","language") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "messages_organisation_id_conversation_id_created_at_index" ON "messages" USING btree ("organisation_id","conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_organisation_id_lead_id_created_at_index" ON "messages" USING btree ("organisation_id","lead_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_provider_provider_message_id_index" ON "messages" USING btree ("provider","provider_message_id");--> statement-breakpoint
CREATE INDEX "messages_organisation_id_broadcast_id_index" ON "messages" USING btree ("organisation_id","broadcast_id");--> statement-breakpoint
CREATE INDEX "qa_scorecards_organisation_id_call_id_index" ON "qa_scorecards" USING btree ("organisation_id","call_id");--> statement-breakpoint
CREATE INDEX "tracked_link_events_organisation_id_link_id_occurred_at_index" ON "tracked_link_events" USING btree ("organisation_id","link_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tracked_links_code_index" ON "tracked_links" USING btree ("code");--> statement-breakpoint
CREATE INDEX "tracked_links_organisation_id_lead_id_index" ON "tracked_links" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE INDEX "tracked_links_organisation_id_listing_id_index" ON "tracked_links" USING btree ("organisation_id","listing_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transcripts_call_id_index" ON "transcripts" USING btree ("call_id");--> statement-breakpoint
CREATE INDEX "reminders_status_send_at_index" ON "reminders" USING btree ("status","send_at");--> statement-breakpoint
CREATE INDEX "reminders_organisation_id_entity_type_entity_id_index" ON "reminders" USING btree ("organisation_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "routes_organisation_id_agent_user_id_date_index" ON "routes" USING btree ("organisation_id","agent_user_id","date");--> statement-breakpoint
CREATE INDEX "tasks_organisation_id_assignee_id_status_due_at_index" ON "tasks" USING btree ("organisation_id","assignee_id","status","due_at");--> statement-breakpoint
CREATE INDEX "tasks_organisation_id_lead_id_index" ON "tasks" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE INDEX "tasks_overdue_idx" ON "tasks" USING btree ("organisation_id","due_at") WHERE status = 'open' and deleted_at is null;--> statement-breakpoint
CREATE INDEX "visit_feedback_organisation_id_visit_id_index" ON "visit_feedback" USING btree ("organisation_id","visit_id");--> statement-breakpoint
CREATE INDEX "visit_feedback_organisation_id_listing_id_index" ON "visit_feedback" USING btree ("organisation_id","listing_id");--> statement-breakpoint
CREATE INDEX "visit_listings_organisation_id_visit_id_index" ON "visit_listings" USING btree ("organisation_id","visit_id");--> statement-breakpoint
CREATE INDEX "visit_listings_organisation_id_listing_id_index" ON "visit_listings" USING btree ("organisation_id","listing_id");--> statement-breakpoint
CREATE UNIQUE INDEX "visits_organisation_id_code_index" ON "visits" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "visits_organisation_id_agent_user_id_scheduled_start_index" ON "visits" USING btree ("organisation_id","agent_user_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "visits_organisation_id_lead_id_index" ON "visits" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE INDEX "visits_organisation_id_status_scheduled_start_index" ON "visits" USING btree ("organisation_id","status","scheduled_start");--> statement-breakpoint
CREATE UNIQUE INDEX "visits_reschedule_token_index" ON "visits" USING btree ("reschedule_token");--> statement-breakpoint
CREATE UNIQUE INDEX "visits_organisation_id_client_device_id_index" ON "visits" USING btree ("organisation_id","client_device_id");--> statement-breakpoint
CREATE INDEX "walk_ins_organisation_id_branch_id_checked_in_at_index" ON "walk_ins" USING btree ("organisation_id","branch_id","checked_in_at");--> statement-breakpoint
CREATE UNIQUE INDEX "amenities_organisation_id_key_index" ON "amenities" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "buildings_organisation_id_slug_index" ON "buildings" USING btree ("organisation_id","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "buildings_organisation_id_micro_market_id_index" ON "buildings" USING btree ("organisation_id","micro_market_id");--> statement-breakpoint
CREATE INDEX "buildings_search_index" ON "buildings" USING gin ("search");--> statement-breakpoint
CREATE INDEX "buildings_name_index" ON "buildings" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "buildings_lat_lng_index" ON "buildings" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "construction_milestones_organisation_id_project_id_sequence_index" ON "construction_milestones" USING btree ("organisation_id","project_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "developers_organisation_id_slug_index" ON "developers" USING btree ("organisation_id","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE UNIQUE INDEX "floors_tower_id_number_index" ON "floors" USING btree ("tower_id","number");--> statement-breakpoint
CREATE INDEX "listing_documents_organisation_id_property_id_index" ON "listing_documents" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "listing_documents_organisation_id_listing_id_index" ON "listing_documents" USING btree ("organisation_id","listing_id");--> statement-breakpoint
CREATE INDEX "listing_media_organisation_id_listing_id_position_index" ON "listing_media" USING btree ("organisation_id","listing_id","position");--> statement-breakpoint
CREATE INDEX "listing_media_organisation_id_building_id_index" ON "listing_media" USING btree ("organisation_id","building_id");--> statement-breakpoint
CREATE INDEX "listing_media_organisation_id_project_id_index" ON "listing_media" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_publications_listing_id_channel_index" ON "listing_publications" USING btree ("listing_id","channel");--> statement-breakpoint
CREATE INDEX "listing_publications_organisation_id_channel_status_index" ON "listing_publications" USING btree ("organisation_id","channel","status");--> statement-breakpoint
CREATE UNIQUE INDEX "listings_organisation_id_code_index" ON "listings" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "listings_organisation_id_slug_index" ON "listings" USING btree ("organisation_id","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "listings_organisation_id_status_listing_type_index" ON "listings" USING btree ("organisation_id","status","listing_type") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "listings_organisation_id_micro_market_id_listing_type_status_index" ON "listings" USING btree ("organisation_id","micro_market_id","listing_type","status") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "listings_organisation_id_agent_user_id_status_index" ON "listings" USING btree ("organisation_id","agent_user_id","status");--> statement-breakpoint
CREATE INDEX "listings_organisation_id_property_id_index" ON "listings" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "listings_organisation_id_building_id_index" ON "listings" USING btree ("organisation_id","building_id");--> statement-breakpoint
CREATE INDEX "listings_organisation_id_project_id_index" ON "listings" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE INDEX "listings_public_rent_idx" ON "listings" USING btree ("organisation_id","micro_market_id","bhk","rent_paise_monthly") WHERE is_published and deleted_at is null and listing_type in ('rent','lease');--> statement-breakpoint
CREATE INDEX "listings_public_sale_idx" ON "listings" USING btree ("organisation_id","micro_market_id","bhk","price_paise") WHERE is_published and deleted_at is null and listing_type not in ('rent','lease');--> statement-breakpoint
CREATE INDEX "listings_lat_lng_index" ON "listings" USING btree ("lat","lng") WHERE is_published;--> statement-breakpoint
CREATE INDEX "listings_search_index" ON "listings" USING gin ("search");--> statement-breakpoint
CREATE INDEX "listings_title_index" ON "listings" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "mandates_organisation_id_property_id_index" ON "mandates" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "mandates_organisation_id_status_end_date_index" ON "mandates" USING btree ("organisation_id","status","end_date");--> statement-breakpoint
CREATE UNIQUE INDEX "micro_markets_organisation_id_slug_index" ON "micro_markets" USING btree ("organisation_id","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "micro_markets_organisation_id_parent_id_index" ON "micro_markets" USING btree ("organisation_id","parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_plan_stages_plan_id_sequence_index" ON "payment_plan_stages" USING btree ("plan_id","sequence");--> statement-breakpoint
CREATE INDEX "payment_plans_organisation_id_project_id_index" ON "payment_plans" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE INDEX "price_history_organisation_id_listing_id_created_at_index" ON "price_history" USING btree ("organisation_id","listing_id","created_at");--> statement-breakpoint
CREATE INDEX "pricing_schemes_organisation_id_project_id_is_active_index" ON "pricing_schemes" USING btree ("organisation_id","project_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organisation_id_slug_index" ON "projects" USING btree ("organisation_id","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "projects_organisation_id_micro_market_id_status_index" ON "projects" USING btree ("organisation_id","micro_market_id","status");--> statement-breakpoint
CREATE INDEX "projects_search_index" ON "projects" USING gin ("search");--> statement-breakpoint
CREATE INDEX "properties_organisation_id_building_id_index" ON "properties" USING btree ("organisation_id","building_id");--> statement-breakpoint
CREATE INDEX "properties_organisation_id_micro_market_id_property_type_index" ON "properties" USING btree ("organisation_id","micro_market_id","property_type");--> statement-breakpoint
CREATE INDEX "properties_lat_lng_index" ON "properties" USING btree ("lat","lng");--> statement-breakpoint
CREATE UNIQUE INDEX "property_owners_property_id_contact_id_index" ON "property_owners" USING btree ("property_id","contact_id");--> statement-breakpoint
CREATE INDEX "property_owners_organisation_id_contact_id_index" ON "property_owners" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE INDEX "towers_organisation_id_project_id_index" ON "towers" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE INDEX "unit_holds_organisation_id_unit_id_started_at_index" ON "unit_holds" USING btree ("organisation_id","unit_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "units_tower_id_unit_number_index" ON "units" USING btree ("tower_id","unit_number");--> statement-breakpoint
CREATE INDEX "units_organisation_id_project_id_status_index" ON "units" USING btree ("organisation_id","project_id","status");--> statement-breakpoint
CREATE INDEX "units_hold_expiry_idx" ON "units" USING btree ("hold_expires_at") WHERE status = 'hold';--> statement-breakpoint
CREATE UNIQUE INDEX "alerts_saved_search_id_listing_id_index" ON "alerts" USING btree ("saved_search_id","listing_id");--> statement-breakpoint
CREATE INDEX "alerts_organisation_id_status_index" ON "alerts" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "matches_organisation_id_listing_id_lead_id_index" ON "matches" USING btree ("organisation_id","listing_id","lead_id");--> statement-breakpoint
CREATE INDEX "matches_organisation_id_lead_id_score_index" ON "matches" USING btree ("organisation_id","lead_id","score");--> statement-breakpoint
CREATE INDEX "matches_organisation_id_listing_id_score_index" ON "matches" USING btree ("organisation_id","listing_id","score");--> statement-breakpoint
CREATE INDEX "saved_searches_organisation_id_is_active_index" ON "saved_searches" USING btree ("organisation_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "saved_searches_unsubscribe_token_index" ON "saved_searches" USING btree ("unsubscribe_token");--> statement-breakpoint
CREATE INDEX "deposit_ledger_entries_organisation_id_lease_id_occurred_at_index" ON "deposit_ledger_entries" USING btree ("organisation_id","lease_id","occurred_at");--> statement-breakpoint
CREATE INDEX "deposit_ledger_entries_entry_group_id_index" ON "deposit_ledger_entries" USING btree ("entry_group_id");--> statement-breakpoint
CREATE INDEX "inspections_organisation_id_lease_id_index" ON "inspections" USING btree ("organisation_id","lease_id");--> statement-breakpoint
CREATE INDEX "inspections_organisation_id_property_id_index" ON "inspections" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "key_movements_organisation_id_key_id_occurred_at_index" ON "key_movements" USING btree ("organisation_id","key_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lease_parties_lease_id_contact_id_role_index" ON "lease_parties" USING btree ("lease_id","contact_id","role");--> statement-breakpoint
CREATE INDEX "lease_parties_organisation_id_contact_id_index" ON "lease_parties" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leases_organisation_id_code_index" ON "leases" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "leases_organisation_id_status_end_date_index" ON "leases" USING btree ("organisation_id","status","end_date");--> statement-breakpoint
CREATE INDEX "leases_organisation_id_renewal_status_end_date_index" ON "leases" USING btree ("organisation_id","renewal_status","end_date");--> statement-breakpoint
CREATE INDEX "leases_organisation_id_property_id_index" ON "leases" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "maintenance_requests_organisation_id_status_index" ON "maintenance_requests" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE INDEX "maintenance_requests_organisation_id_property_id_index" ON "maintenance_requests" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "property_keys_organisation_id_property_id_index" ON "property_keys" USING btree ("organisation_id","property_id");--> statement-breakpoint
CREATE INDEX "property_keys_organisation_id_status_index" ON "property_keys" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "property_keys_organisation_id_tag_number_index" ON "property_keys" USING btree ("organisation_id","tag_number");--> statement-breakpoint
CREATE UNIQUE INDEX "rent_schedules_lease_id_period_start_index" ON "rent_schedules" USING btree ("lease_id","period_start");--> statement-breakpoint
CREATE INDEX "rent_schedules_organisation_id_status_due_date_index" ON "rent_schedules" USING btree ("organisation_id","status","due_date");--> statement-breakpoint
CREATE INDEX "bank_accounts_organisation_id_project_id_index" ON "bank_accounts" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_applicants_booking_id_contact_id_index" ON "booking_applicants" USING btree ("booking_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_organisation_id_code_index" ON "bookings" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_active_unit_uq" ON "bookings" USING btree ("unit_id") WHERE status <> 'cancelled' and deleted_at is null;--> statement-breakpoint
CREATE INDEX "bookings_organisation_id_project_id_status_index" ON "bookings" USING btree ("organisation_id","project_id","status");--> statement-breakpoint
CREATE INDEX "commission_rules_organisation_id_deal_type_is_active_index" ON "commission_rules" USING btree ("organisation_id","deal_type","is_active");--> statement-breakpoint
CREATE INDEX "commissions_organisation_id_status_due_date_index" ON "commissions" USING btree ("organisation_id","status","due_date");--> statement-breakpoint
CREATE INDEX "commissions_organisation_id_user_id_status_index" ON "commissions" USING btree ("organisation_id","user_id","status");--> statement-breakpoint
CREATE INDEX "commissions_organisation_id_partner_id_status_index" ON "commissions" USING btree ("organisation_id","partner_id","status");--> statement-breakpoint
CREATE INDEX "commissions_organisation_id_deal_id_index" ON "commissions" USING btree ("organisation_id","deal_id");--> statement-breakpoint
CREATE INDEX "cost_sheets_organisation_id_unit_id_index" ON "cost_sheets" USING btree ("organisation_id","unit_id");--> statement-breakpoint
CREATE INDEX "cost_sheets_organisation_id_lead_id_index" ON "cost_sheets" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE INDEX "deal_participants_organisation_id_deal_id_index" ON "deal_participants" USING btree ("organisation_id","deal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deals_organisation_id_code_index" ON "deals" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "deals_organisation_id_stage_id_index" ON "deals" USING btree ("organisation_id","stage_id");--> statement-breakpoint
CREATE INDEX "deals_organisation_id_agent_user_id_status_index" ON "deals" USING btree ("organisation_id","agent_user_id","status");--> statement-breakpoint
CREATE INDEX "deals_organisation_id_status_closed_at_index" ON "deals" USING btree ("organisation_id","status","closed_at");--> statement-breakpoint
CREATE INDEX "deals_organisation_id_lead_id_index" ON "deals" USING btree ("organisation_id","lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "demands_organisation_id_code_index" ON "demands" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "demands_organisation_id_status_due_date_index" ON "demands" USING btree ("organisation_id","status","due_date");--> statement-breakpoint
CREATE INDEX "demands_organisation_id_booking_id_index" ON "demands" USING btree ("organisation_id","booking_id");--> statement-breakpoint
CREATE INDEX "expenses_organisation_id_deal_id_index" ON "expenses" USING btree ("organisation_id","deal_id");--> statement-breakpoint
CREATE INDEX "expenses_organisation_id_campaign_id_index" ON "expenses" USING btree ("organisation_id","campaign_id");--> statement-breakpoint
CREATE INDEX "expenses_organisation_id_incurred_on_index" ON "expenses" USING btree ("organisation_id","incurred_on");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_organisation_id_code_index" ON "invoices" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "invoices_organisation_id_status_issue_date_index" ON "invoices" USING btree ("organisation_id","status","issue_date");--> statement-breakpoint
CREATE INDEX "kyc_documents_organisation_id_contact_id_index" ON "kyc_documents" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE INDEX "kyc_documents_organisation_id_booking_id_index" ON "kyc_documents" USING btree ("organisation_id","booking_id");--> statement-breakpoint
CREATE INDEX "offers_organisation_id_deal_id_created_at_index" ON "offers" USING btree ("organisation_id","deal_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_organisation_id_booking_id_index" ON "payments" USING btree ("organisation_id","booking_id");--> statement-breakpoint
CREATE INDEX "payments_organisation_id_deal_id_index" ON "payments" USING btree ("organisation_id","deal_id");--> statement-breakpoint
CREATE INDEX "payments_organisation_id_status_received_at_index" ON "payments" USING btree ("organisation_id","status","received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_gateway_order_id_index" ON "payments" USING btree ("gateway_order_id");--> statement-breakpoint
CREATE INDEX "payouts_organisation_id_status_index" ON "payouts" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_organisation_id_code_index" ON "receipts" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_payment_id_index" ON "receipts" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "partner_brokerage_slabs_organisation_id_project_id_index" ON "partner_brokerage_slabs" USING btree ("organisation_id","project_id");--> statement-breakpoint
CREATE INDEX "partner_listing_shares_organisation_id_listing_id_index" ON "partner_listing_shares" USING btree ("organisation_id","listing_id");--> statement-breakpoint
CREATE INDEX "partner_listing_shares_organisation_id_partner_id_index" ON "partner_listing_shares" USING btree ("organisation_id","partner_id");--> statement-breakpoint
CREATE INDEX "partner_registrations_organisation_id_partner_id_outcome_index" ON "partner_registrations" USING btree ("organisation_id","partner_id","outcome");--> statement-breakpoint
CREATE INDEX "partner_registrations_organisation_id_contact_id_index" ON "partner_registrations" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE INDEX "partners_organisation_id_kind_status_index" ON "partners" USING btree ("organisation_id","kind","status");--> statement-breakpoint
CREATE UNIQUE INDEX "partners_organisation_id_contact_id_index" ON "partners" USING btree ("organisation_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ad_spend_organisation_id_platform_external_campaign_id_date_index" ON "ad_spend" USING btree ("organisation_id","platform","external_campaign_id","date");--> statement-breakpoint
CREATE INDEX "ad_spend_organisation_id_campaign_id_date_index" ON "ad_spend" USING btree ("organisation_id","campaign_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "audience_syncs_segment_id_platform_index" ON "audience_syncs" USING btree ("segment_id","platform");--> statement-breakpoint
CREATE INDEX "budget_requests_organisation_id_status_index" ON "budget_requests" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "conversion_events_organisation_id_platform_external_event_id_index" ON "conversion_events" USING btree ("organisation_id","platform","external_event_id");--> statement-breakpoint
CREATE INDEX "conversion_events_organisation_id_status_index" ON "conversion_events" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_responses_token_index" ON "feedback_responses" USING btree ("token");--> statement-breakpoint
CREATE INDEX "feedback_responses_organisation_id_kind_submitted_at_index" ON "feedback_responses" USING btree ("organisation_id","kind","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "referrals_organisation_id_code_index" ON "referrals" USING btree ("organisation_id","code");--> statement-breakpoint
CREATE INDEX "referrals_organisation_id_referrer_contact_id_index" ON "referrals" USING btree ("organisation_id","referrer_contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "segment_members_segment_id_contact_id_index" ON "segment_members" USING btree ("segment_id","contact_id");--> statement-breakpoint
CREATE INDEX "segments_organisation_id_entity_index" ON "segments" USING btree ("organisation_id","entity");--> statement-breakpoint
CREATE INDEX "workflow_run_steps_organisation_id_run_id_index" ON "workflow_run_steps" USING btree ("organisation_id","run_id");--> statement-breakpoint
CREATE INDEX "workflow_runs_organisation_id_workflow_id_status_index" ON "workflow_runs" USING btree ("organisation_id","workflow_id","status");--> statement-breakpoint
CREATE INDEX "workflow_runs_status_next_wake_at_index" ON "workflow_runs" USING btree ("status","next_wake_at");--> statement-breakpoint
CREATE INDEX "workflow_runs_organisation_id_subject_type_subject_id_index" ON "workflow_runs" USING btree ("organisation_id","subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "workflows_organisation_id_status_trigger_index" ON "workflows" USING btree ("organisation_id","status","trigger");--> statement-breakpoint
CREATE UNIQUE INDEX "area_guides_organisation_id_slug_locale_index" ON "area_guides" USING btree ("organisation_id","slug","locale") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "area_guides_organisation_id_micro_market_id_index" ON "area_guides" USING btree ("organisation_id","micro_market_id");--> statement-breakpoint
CREATE INDEX "blocks_organisation_id_type_index" ON "blocks" USING btree ("organisation_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_organisation_id_kind_slug_index" ON "categories" USING btree ("organisation_id","kind","slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "form_submissions_organisation_id_form_id_created_at_index" ON "form_submissions" USING btree ("organisation_id","form_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "forms_organisation_id_key_index" ON "forms" USING btree ("organisation_id","key") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "media_organisation_id_folder_id_created_at_index" ON "media" USING btree ("organisation_id","folder_id","created_at");--> statement-breakpoint
CREATE INDEX "media_organisation_id_kind_index" ON "media" USING btree ("organisation_id","kind");--> statement-breakpoint
CREATE INDEX "media_tags_index" ON "media" USING gin ("tags");--> statement-breakpoint
CREATE UNIQUE INDEX "media_bucket_storage_key_index" ON "media" USING btree ("bucket","storage_key");--> statement-breakpoint
CREATE INDEX "media_folders_organisation_id_parent_id_index" ON "media_folders" USING btree ("organisation_id","parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "menus_organisation_id_key_locale_index" ON "menus" USING btree ("organisation_id","key","locale");--> statement-breakpoint
CREATE UNIQUE INDEX "page_versions_page_id_version_index" ON "page_versions" USING btree ("page_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "pages_organisation_id_slug_locale_index" ON "pages" USING btree ("organisation_id","slug","locale") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "pages_organisation_id_status_index" ON "pages" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "posts_organisation_id_kind_slug_locale_index" ON "posts" USING btree ("organisation_id","kind","slug","locale") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "posts_organisation_id_status_published_at_index" ON "posts" USING btree ("organisation_id","status","published_at");--> statement-breakpoint
CREATE INDEX "posts_search_index" ON "posts" USING gin ("search");--> statement-breakpoint
CREATE UNIQUE INDEX "redirects_organisation_id_from_path_index" ON "redirects" USING btree ("organisation_id","from_path") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "review_requests_organisation_id_status_index" ON "review_requests" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_organisation_id_source_external_id_index" ON "reviews" USING btree ("organisation_id","source","external_id");--> statement-breakpoint
CREATE INDEX "reviews_organisation_id_is_published_reviewed_at_index" ON "reviews" USING btree ("organisation_id","is_published","reviewed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "site_settings_organisation_id_key_index" ON "site_settings" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE INDEX "achievements_organisation_id_user_id_index" ON "achievements" USING btree ("organisation_id","user_id");--> statement-breakpoint
CREATE INDEX "dashboards_organisation_id_role_key_index" ON "dashboards" USING btree ("organisation_id","role_key");--> statement-breakpoint
CREATE INDEX "dashboards_organisation_id_owner_user_id_index" ON "dashboards" USING btree ("organisation_id","owner_user_id");--> statement-breakpoint
CREATE INDEX "market_stats_organisation_id_micro_market_id_metric_month_index" ON "market_stats" USING btree ("organisation_id","micro_market_id","metric","month");--> statement-breakpoint
CREATE INDEX "market_stats_organisation_id_building_id_metric_month_index" ON "market_stats" USING btree ("organisation_id","building_id","metric","month");--> statement-breakpoint
CREATE INDEX "report_schedules_is_active_next_run_at_index" ON "report_schedules" USING btree ("is_active","next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_organisation_id_key_index" ON "reports" USING btree ("organisation_id","key");--> statement-breakpoint
CREATE INDEX "reports_organisation_id_owner_user_id_index" ON "reports" USING btree ("organisation_id","owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "targets_organisation_id_user_id_team_id_metric_period_period_start_index" ON "targets" USING btree ("organisation_id","user_id","team_id","metric","period","period_start");--> statement-breakpoint
CREATE INDEX "widgets_organisation_id_dashboard_id_index" ON "widgets" USING btree ("organisation_id","dashboard_id");--> statement-breakpoint
CREATE INDEX "ai_outputs_organisation_id_subject_type_subject_id_kind_index" ON "ai_outputs" USING btree ("organisation_id","subject_type","subject_id","kind");--> statement-breakpoint
CREATE INDEX "ai_outputs_organisation_id_kind_created_at_index" ON "ai_outputs" USING btree ("organisation_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "imports_organisation_id_status_index" ON "imports" USING btree ("organisation_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "inbound_endpoints_slug_index" ON "inbound_endpoints" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "inbound_events_organisation_id_provider_idempotency_key_index" ON "inbound_events" USING btree ("organisation_id","provider","idempotency_key");--> statement-breakpoint
CREATE INDEX "inbound_events_organisation_id_status_created_at_index" ON "inbound_events" USING btree ("organisation_id","status","created_at");--> statement-breakpoint
CREATE INDEX "inbound_events_organisation_id_domain_created_at_index" ON "inbound_events" USING btree ("organisation_id","domain","created_at");--> statement-breakpoint
CREATE INDEX "integration_accounts_organisation_id_domain_index" ON "integration_accounts" USING btree ("organisation_id","domain");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_accounts_organisation_id_domain_provider_user_id_index" ON "integration_accounts" USING btree ("organisation_id","domain","provider","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preferences_user_id_type_index" ON "notification_preferences" USING btree ("user_id","type");--> statement-breakpoint
CREATE INDEX "notifications_organisation_id_user_id_read_at_created_at_index" ON "notifications" USING btree ("organisation_id","user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "saved_views_organisation_id_module_owner_user_id_index" ON "saved_views" USING btree ("organisation_id","module","owner_user_id");--> statement-breakpoint
CREATE INDEX "sync_logs_organisation_id_integration_account_id_started_at_index" ON "sync_logs" USING btree ("organisation_id","integration_account_id","started_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_organisation_id_webhook_id_created_at_index" ON "webhook_deliveries" USING btree ("organisation_id","webhook_id","created_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_status_next_retry_at_index" ON "webhook_deliveries" USING btree ("status","next_retry_at");--> statement-breakpoint
CREATE INDEX "webhooks_organisation_id_is_active_index" ON "webhooks" USING btree ("organisation_id","is_active");