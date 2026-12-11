import { pgEnum } from 'drizzle-orm/pg-core';

// Tenancy, auth, RBAC
export const orgStatus = pgEnum('org_status', ['trial', 'active', 'suspended', 'closed']);
export const userAvailability = pgEnum('user_availability', ['available', 'away', 'on_leave', 'offline']);
export const teamKind = pgEnum('team_kind', ['management', 'sales', 'presales', 'calling', 'leasing', 'projects', 'accounts', 'content', 'front_desk']);
export const dataScope = pgEnum('data_scope', ['own', 'team', 'branch', 'all']);
export const appModule = pgEnum('app_module', [
  'leads', 'contacts', 'owners', 'listings', 'properties', 'buildings', 'projects', 'units', 'matching',
  'calls', 'call_queues', 'inbox', 'templates', 'broadcasts', 'tasks', 'visits', 'walk_ins',
  'leases', 'deposits', 'keys', 'maintenance', 'deals', 'bookings', 'payments', 'commissions', 'invoices',
  'expenses', 'partners', 'campaigns', 'routing', 'automation', 'segments', 'ads', 'cms', 'media',
  'reports', 'dashboards', 'targets', 'settings', 'users', 'roles', 'audit', 'integrations', 'api_keys', 'ai',
]);
export const permAction = pgEnum('perm_action', ['view', 'create', 'edit', 'delete', 'export', 'import', 'approve', 'assign']);
export const fieldAccess = pgEnum('field_access', ['hidden', 'masked', 'read', 'edit']);
export const actorType = pgEnum('actor_type', ['user', 'system', 'api_key', 'portal_user', 'mcp', 'workflow']);
export const auditAction = pgEnum('audit_action', [
  'create', 'update', 'delete', 'restore', 'export', 'import', 'view_sensitive', 'login', 'logout',
  'permission_change', 'merge', 'assign', 'send', 'approve', 'reject',
]);
export const approvalKind = pgEnum('approval_kind', ['discount', 'booking', 'deletion', 'budget', 'payout', 'refund', 'export', 'price_change']);
export const approvalStatus = pgEnum('approval_status', ['pending', 'approved', 'rejected', 'cancelled']);
export const fieldType = pgEnum('field_type', ['text', 'long_text', 'number', 'money', 'date', 'datetime', 'boolean', 'select', 'multi_select', 'phone', 'email', 'url', 'user', 'contact']);
export const portalKind = pgEnum('portal_kind', ['owner', 'tenant', 'buyer', 'partner']);
export const otpPurpose = pgEnum('otp_purpose', ['portal_login', 'kiosk', 'saved_search', 'enquiry', 'staff_login']);

// Contacts and consent
export const contactKind = pgEnum('contact_kind', ['person', 'company']);
export const contactRole = pgEnum('contact_role', ['lead', 'buyer', 'tenant', 'owner', 'landlord', 'co_broker', 'partner', 'vendor', 'developer', 'other']);
export const consentPurpose = pgEnum('consent_purpose', ['data_processing', 'marketing', 'transactional', 'calls', 'whatsapp', 'sms', 'email', 'ads_matching']);
export const consentStatus = pgEnum('consent_status', ['granted', 'withdrawn']);
export const dpdpRequestKind = pgEnum('dpdp_request_kind', ['access', 'export', 'correction', 'erasure', 'withdraw_consent']);
export const requestStatus = pgEnum('request_status', ['open', 'in_progress', 'completed', 'rejected']);
export const suppressionReason = pgEnum('suppression_reason', ['dnd_registry', 'opt_out', 'bounced', 'complaint', 'manual', 'invalid']);

// Leads, campaigns, routing
export const sourceCategory = pgEnum('source_category', [
  'portal', 'social_ads', 'search_ads', 'website', 'messaging', 'phone', 'walk_in', 'referral',
  'co_broker', 'channel_partner', 'offline_media', 'email', 'import', 'manual', 'cold_list',
]);
export const campaignKind = pgEnum('campaign_kind', ['project', 'umbrella', 'listing', 'brand', 'calling']);
export const campaignStatus = pgEnum('campaign_status', ['draft', 'active', 'paused', 'ended']);
export const dealType = pgEnum('deal_type', ['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale']);
export const stageCategory = pgEnum('stage_category', ['open', 'won', 'lost']);
export const leadStatus = pgEnum('lead_status', ['new', 'open', 'won', 'lost', 'junk', 'dormant']);
export const temperature = pgEnum('temperature', ['hot', 'warm', 'cold']);
export const leadIntent = pgEnum('lead_intent', ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out']);
export const propertySegment = pgEnum('property_segment', ['residential', 'commercial']);
export const possessionTimeline = pgEnum('possession_timeline', ['immediate', 'within_3m', 'within_6m', 'within_1y', 'beyond_1y', 'flexible']);
export const purchasePurpose = pgEnum('purchase_purpose', ['self_use', 'investment', 'both']);
export const financing = pgEnum('financing', ['home_loan', 'cash', 'mixed', 'undecided']);
export const tenantProfile = pgEnum('tenant_profile', ['family', 'company_lease', 'working_professionals', 'students', 'any']);
export const touchKind = pgEnum('touch_kind', ['first', 'last', 'other']);
export const routingStrategy = pgEnum('routing_strategy', ['specific_user', 'round_robin', 'weighted', 'least_loaded', 'sticky_previous_owner', 'team_queue']);
export const assignmentReason = pgEnum('assignment_reason', ['rule', 'manual', 'sticky', 'fallback', 'sla_escalation', 'bulk', 'push_to_sales', 'walk_in', 'import']);

// Activities, calls, messaging
export const activityType = pgEnum('activity_type', [
  'call', 'whatsapp', 'sms', 'email', 'instagram', 'note', 'task', 'visit', 'stage_change', 'assignment',
  'listing_shared', 'listing_opened', 'document', 'payment', 'enquiry', 'merge', 'offer', 'lease_event',
  'deposit_event', 'ai', 'system', 'field_change',
]);
export const subjectType = pgEnum('subject_type', ['lead', 'contact', 'listing', 'property', 'building', 'project', 'unit', 'deal', 'booking', 'lease', 'partner']);
export const direction = pgEnum('direction', ['inbound', 'outbound']);
export const callStatus = pgEnum('call_status', ['queued', 'ringing', 'in_progress', 'completed', 'missed', 'no_answer', 'busy', 'failed', 'cancelled']);
export const telephonyProvider = pgEnum('telephony_provider', ['mock', 'acefone', 'exotel', 'myoperator', 'tata_smartflo', 'knowlarity', 'mcube', 'twilio', 'sip']);
export const dispositionCategory = pgEnum('disposition_category', ['connected_positive', 'connected_neutral', 'connected_negative', 'callback', 'not_connected', 'wrong_number', 'dnd']);
export const dialerMode = pgEnum('dialer_mode', ['manual', 'preview', 'power']);
export const callingListKind = pgEnum('calling_list_kind', ['enquired', 'cold']);
export const queueStatus = pgEnum('queue_status', ['draft', 'active', 'paused', 'completed']);
export const queueItemStatus = pgEnum('queue_item_status', ['pending', 'in_progress', 'done', 'skipped', 'dnd_blocked', 'max_attempts']);
export const scrubStatus = pgEnum('scrub_status', ['not_required', 'pending', 'done', 'failed']);
export const sentiment = pgEnum('sentiment', ['positive', 'neutral', 'negative', 'mixed']);
export const messageChannel = pgEnum('message_channel', ['whatsapp', 'sms', 'email', 'instagram_dm', 'facebook_messenger', 'website_chat']);
export const conversationStatus = pgEnum('conversation_status', ['open', 'pending', 'snoozed', 'closed']);
export const messageStatus = pgEnum('message_status', ['queued', 'sent', 'delivered', 'read', 'failed', 'received']);
export const templateCategory = pgEnum('template_category', ['marketing', 'utility', 'authentication', 'service', 'transactional']);
export const templateApproval = pgEnum('template_approval', ['draft', 'pending', 'approved', 'rejected', 'paused']);
export const broadcastStatus = pgEnum('broadcast_status', ['draft', 'scheduled', 'sending', 'completed', 'cancelled', 'failed']);
export const linkEvent = pgEnum('link_event', ['open', 'photo_view', 'video_play', 'brochure_download', 'cta_click', 'map_open']);

// Tasks, visits, walk-ins
export const taskType = pgEnum('task_type', ['callback', 'follow_up', 'meeting', 'site_visit', 'document', 'payment', 'custom']);
export const taskStatus = pgEnum('task_status', ['open', 'done', 'cancelled', 'snoozed']);
export const priority = pgEnum('priority', ['low', 'normal', 'high', 'urgent']);
export const reminderChannel = pgEnum('reminder_channel', ['in_app', 'push', 'email', 'whatsapp', 'sms']);
export const deliveryStatus = pgEnum('delivery_status', ['pending', 'sent', 'failed', 'cancelled']);
export const visitType = pgEnum('visit_type', ['site_visit', 'home_visit', 'video_tour', 'office_meeting']);
export const visitStatus = pgEnum('visit_status', ['requested', 'scheduled', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled', 'rescheduled']);
export const bookedVia = pgEnum('booked_via', ['crm', 'website', 'portal', 'whatsapp', 'kiosk', 'partner']);
export const budgetReaction = pgEnum('budget_reaction', ['within', 'stretch', 'over']);
export const walkInMode = pgEnum('walk_in_mode', ['kiosk', 'front_desk', 'qr']);

// Inventory
export const propertyType = pgEnum('property_type', [
  'apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving', 'office', 'shop', 'showroom',
  'warehouse', 'land', 'building',
]);
export const listingType = pgEnum('listing_type', ['resale', 'rent', 'lease', 'new_project', 'pre_leased', 'redevelopment']);
export const listingStatus = pgEnum('listing_status', ['draft', 'available', 'on_hold', 'under_offer', 'sold', 'rented', 'off_market', 'expired']);
export const furnishing = pgEnum('furnishing', ['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play']);
export const facing = pgEnum('facing', ['north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west']);
export const certStatus = pgEnum('cert_status', ['received', 'partial', 'pending', 'not_applicable', 'unknown']);
export const priceQualifier = pgEnum('price_qualifier', ['fixed', 'negotiable', 'on_request', 'all_inclusive', 'plus_taxes', 'starting_from']);
export const displayPriceRule = pgEnum('display_price_rule', ['show', 'on_request', 'range']);
export const petPolicy = pgEnum('pet_policy', ['allowed', 'not_allowed', 'negotiable']);
export const projectStatus = pgEnum('project_status', ['pre_launch', 'launched', 'under_construction', 'ready', 'completed']);
export const unitStatus = pgEnum('unit_status', ['not_released', 'available', 'hold', 'booked', 'sold', 'blocked']);
export const mediaKind = pgEnum('media_kind', ['image', 'video', 'document', 'audio']);
export const listingMediaRole = pgEnum('listing_media_role', ['photo', 'video', 'floor_plan', 'tour_360', 'brochure', 'reel', 'master_plan']);
export const documentKind = pgEnum('document_kind', [
  'title_deed', 'oc', 'cc', 'society_noc', 'index_ii', 'sale_agreement', 'leave_licence', 'property_tax_receipt',
  'electricity_bill', 'police_verification', 'pan', 'aadhaar', 'photo', 'address_proof', 'gst_certificate',
  'cancelled_cheque', 'mandate', 'rera_certificate', 'other',
]);
export const priceField = pgEnum('price_field', ['price', 'rent', 'deposit', 'maintenance']);
export const publicationChannel = pgEnum('publication_channel', ['website', '99acres', 'magicbricks', 'housing', 'nobroker', 'square_yards', 'makaan', 'commonfloor', 'instagram', 'facebook', 'partner_network']);
export const publicationStatus = pgEnum('publication_status', ['pending', 'live', 'paused', 'removed', 'error']);
export const mandateKind = pgEnum('mandate_kind', ['exclusive', 'non_exclusive', 'open']);
export const mandateStatus = pgEnum('mandate_status', ['draft', 'active', 'expired', 'terminated']);
export const ownerRelation = pgEnum('owner_relation', ['owner', 'co_owner', 'poa_holder', 'family_rep']);
export const paymentPlanKind = pgEnum('payment_plan_kind', ['construction_linked', 'time_linked', 'subvention', 'down_payment', 'custom']);
export const planTrigger = pgEnum('plan_trigger', ['on_booking', 'on_agreement', 'days_after_booking', 'construction_milestone', 'on_possession']);

// Matching
export const matchBand = pgEnum('match_band', ['strong', 'good', 'fair']);
export const matchStatus = pgEnum('match_status', ['new', 'shared', 'interested', 'rejected', 'visited', 'dismissed']);
export const alertFrequency = pgEnum('alert_frequency', ['instant', 'daily', 'weekly']);

// Leases
export const leaseStatus = pgEnum('lease_status', ['draft', 'active', 'notice_period', 'expired', 'renewed', 'terminated']);
export const agreementType = pgEnum('agreement_type', ['leave_and_licence', 'commercial_lease', 'rental_agreement']);
export const registrationStatus = pgEnum('registration_status', ['not_started', 'scheduled', 'registered', 'not_required']);
export const policeVerification = pgEnum('police_verification', ['not_started', 'submitted', 'verified', 'not_required']);
export const renewalStatus = pgEnum('renewal_status', ['not_due', 'due_90', 'due_60', 'due_30', 'in_negotiation', 'renewed', 'not_renewing']);
export const leasePartyRole = pgEnum('lease_party_role', ['licensor', 'licensee', 'occupant', 'guarantor', 'poa_holder']);
export const scheduleStatus = pgEnum('schedule_status', ['upcoming', 'due', 'paid', 'partial', 'overdue', 'waived']);
export const depositAccount = pgEnum('deposit_account', ['tenant', 'held_by_pranjal', 'held_by_landlord', 'deductions', 'refunded']);
export const depositEvent = pgEnum('deposit_event', ['received', 'transferred_to_landlord', 'deduction', 'refund', 'adjustment']);
export const ledgerSide = pgEnum('ledger_side', ['debit', 'credit']);
export const maintenanceStatus = pgEnum('maintenance_status', ['open', 'acknowledged', 'awaiting_owner_approval', 'in_progress', 'resolved', 'closed', 'rejected']);
export const keyHolderType = pgEnum('key_holder_type', ['office', 'agent', 'owner', 'tenant', 'vendor', 'other']);
export const keyStatus = pgEnum('key_status', ['in_office', 'checked_out', 'with_owner', 'with_tenant', 'lost']);
export const keyAction = pgEnum('key_action', ['check_out', 'check_in', 'handover', 'returned_to_owner', 'lost']);
export const inspectionKind = pgEnum('inspection_kind', ['move_in', 'move_out', 'periodic']);

// Deals and money
export const dealStatus = pgEnum('deal_status', ['open', 'won', 'lost', 'cancelled']);
export const dealPartyRole = pgEnum('deal_party_role', ['buyer', 'seller', 'tenant', 'landlord', 'co_broker', 'channel_partner', 'agent', 'witness']);
export const offerBy = pgEnum('offer_by', ['buyer', 'seller', 'tenant', 'landlord']);
export const offerStatus = pgEnum('offer_status', ['made', 'countered', 'accepted', 'rejected', 'withdrawn', 'expired']);
export const bookingStatus = pgEnum('booking_status', ['draft', 'kyc_pending', 'pending_approval', 'approved', 'confirmed', 'cancelled']);
export const esignStatus = pgEnum('esign_status', ['not_sent', 'sent', 'signed', 'declined', 'expired']);
export const kycStatus = pgEnum('kyc_status', ['pending', 'verified', 'rejected']);
export const bankPurpose = pgEnum('bank_purpose', ['collection', 'rera_escrow', 'gst', 'stamp_duty', 'brokerage', 'other']);
export const demandStatus = pgEnum('demand_status', ['draft', 'raised', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled']);
export const paymentMode = pgEnum('payment_mode', ['upi', 'neft', 'rtgs', 'imps', 'cheque', 'cash', 'card', 'gateway']);
export const paymentStatus = pgEnum('payment_status', ['pending', 'cleared', 'bounced', 'refunded', 'failed']);
export const beneficiaryType = pgEnum('beneficiary_type', ['firm', 'agent', 'co_broker', 'channel_partner']);
export const commissionBasis = pgEnum('commission_basis', ['percent_of_value', 'months_of_rent', 'fixed', 'slab']);
export const commissionStatus = pgEnum('commission_status', ['projected', 'due', 'invoiced', 'paid', 'settled', 'cancelled']);
export const invoiceKind = pgEnum('invoice_kind', ['brokerage', 'commission', 'renewal', 'other']);
export const invoiceStatus = pgEnum('invoice_status', ['draft', 'issued', 'partially_paid', 'paid', 'void']);
export const payoutStatus = pgEnum('payout_status', ['pending', 'approved', 'paid', 'cancelled']);
export const expenseCategory = pgEnum('expense_category', ['photography', 'ads', 'legal', 'travel', 'printing', 'staging', 'other']);

// Partners
export const partnerKind = pgEnum('partner_kind', ['co_broker', 'channel_partner']);
export const partnerStatus = pgEnum('partner_status', ['invited', 'kyc_pending', 'active', 'suspended']);
export const registrationOutcome = pgEnum('registration_outcome', ['submitted', 'accepted', 'duplicate', 'rejected', 'expired', 'converted']);
export const shareVisibility = pgEnum('share_visibility', ['private', 'selected_partners', 'network']);

// Automation, ads
export const workflowStatus = pgEnum('workflow_status', ['draft', 'active', 'paused', 'archived']);
export const workflowTrigger = pgEnum('workflow_trigger', [
  'lead_created', 'stage_changed', 'visit_scheduled', 'visit_completed', 'visit_missed', 'no_activity',
  'listing_price_dropped', 'listing_matches_requirement', 'lease_expiring', 'birthday', 'anniversary',
  'form_submitted', 'deal_won', 'payment_due', 'manual', 'schedule',
]);
export const runStatus = pgEnum('run_status', ['running', 'waiting', 'completed', 'failed', 'cancelled']);
export const adPlatform = pgEnum('ad_platform', ['meta', 'google']);
export const syncStatus = pgEnum('sync_status', ['pending', 'running', 'succeeded', 'failed']);
export const conversionStatus = pgEnum('conversion_status', ['pending', 'sent', 'failed', 'skipped_no_consent']);
export const feedbackKind = pgEnum('feedback_kind', ['nps', 'csat', 'visit', 'closure']);

// CMS
export const publishStatus = pgEnum('publish_status', ['draft', 'scheduled', 'published', 'archived']);
export const pageKind = pgEnum('page_kind', ['home', 'landing', 'static', 'legal', 'portal_entry']);
export const postKind = pgEnum('post_kind', ['blog', 'guide']);
export const reviewSource = pgEnum('review_source', ['google', 'website', 'manual']);

// Reports
export const visibility = pgEnum('visibility', ['private', 'team', 'org']);
export const targetMetric = pgEnum('target_metric', ['dials', 'connects', 'talk_minutes', 'leads_contacted', 'visits', 'deals', 'revenue', 'listings_added', 'reviews']);
export const targetPeriod = pgEnum('target_period', ['daily', 'weekly', 'monthly', 'quarterly']);

// Notifications, integrations, AI
export const integrationDomain = pgEnum('integration_domain', [
  'telephony', 'whatsapp', 'sms', 'email', 'portal', 'meta_ads', 'google_ads', 'maps', 'geocoding', 'storage',
  'esign', 'kyc', 'payments', 'llm', 'stt', 'calendar', 'webhook',
]);
export const integrationStatus = pgEnum('integration_status', ['connected', 'error', 'disconnected']);
export const inboundStatus = pgEnum('inbound_status', ['received', 'processed', 'failed', 'ignored', 'duplicate']);
export const aiOutputKind = pgEnum('ai_output_kind', [
  'lead_summary', 'next_action', 'reply_draft', 'call_summary', 'requirement_extract', 'listing_copy',
  'photo_caption', 'nl_search', 'nl_report', 'daily_briefing', 'price_suggestion', 'data_quality', 'qa_score',
]);
export const aiOutputStatus = pgEnum('ai_output_status', ['draft', 'accepted', 'edited', 'rejected', 'auto_applied']);
