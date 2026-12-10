
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "ai_generations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string | null,"id": string,"input_hash": string,"kind": string,"model": string,"org_id": string,"output": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"input_hash": string,"kind": string,"model": string,"org_id": string,"output": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"input_hash"?: string,"kind"?: string,"model"?: string,"org_id"?: string,"output"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_generations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_generations_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_generations_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": number,"metadata": NonNullable<Json>,"org_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: never,"metadata"?: NonNullable<Json>,"org_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"metadata"?: NonNullable<Json>,"org_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"check_ins": {
                  Row: {
                    "checked_in_at": string,"checked_in_by": string | null,"event_id": string,"id": string,"method": Database["public"]['Enums']["checkin_source"],"registration_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"event_id": string,"id"?: string,"method": Database["public"]['Enums']["checkin_source"],"registration_id": string
                  }
                  Update: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"event_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["checkin_source"],"registration_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "check_ins_checked_in_by_fkey"
      columns: ["checked_in_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "check_ins_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "check_ins_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: true
      referencedRelation: "registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"created_at": string,"event_id": string | null,"id": string,"last_error": string | null,"locale": Database["public"]['Enums']["app_locale"],"org_id": string | null,"payload": NonNullable<Json>,"priority": number,"provider_id": string | null,"scheduled_for": string,"sent_at": string | null,"status": Database["public"]['Enums']["email_status"],"to_email": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"event_id"?: string | null,"id"?: string,"last_error"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"org_id"?: string | null,"payload"?: NonNullable<Json>,"priority"?: number,"provider_id"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_status"],"to_email": string,"type": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"event_id"?: string | null,"id"?: string,"last_error"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"org_id"?: string | null,"payload"?: NonNullable<Json>,"priority"?: number,"provider_id"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_status"],"to_email"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_outbox_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"event_comoderators": {
                  Row: {
                    "added_by": string | null,"created_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"event_id": string,"user_id": string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_comoderators_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_comoderators_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_comoderators_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_questions": {
                  Row: {
                    "event_id": string,"help_text": string | null,"id": string,"label": string,"options": NonNullable<Json>,"position": number,"required": boolean,"type": Database["public"]['Enums']["question_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"help_text"?: string | null,"id"?: string,"label": string,"options"?: NonNullable<Json>,"position"?: number,"required"?: boolean,"type": Database["public"]['Enums']["question_type"]
                  }
                  Update: {
                    "event_id"?: string,"help_text"?: string | null,"id"?: string,"label"?: string,"options"?: NonNullable<Json>,"position"?: number,"required"?: boolean,"type"?: Database["public"]['Enums']["question_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_questions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "address": string | null,"allow_walk_ins": boolean,"cancel_reason": string | null,"cancelled_at": string | null,"capacity": number | null,"category": string | null,"checked_in_count": number,"checkin_method": Database["public"]['Enums']["checkin_method"],"checkin_opens_minutes": number,"confirmed_count": number,"contact_email": string | null,"contact_name": string | null,"content_locale": Database["public"]['Enums']["app_locale"],"cover_path": string | null,"created_at": string,"created_by": string | null,"description_html": string,"ends_at": string,"group_id": string,"id": string,"is_full": boolean | null,"location_type": Database["public"]['Enums']["location_type"],"online_url": string | null,"org_id": string,"owner_id": string | null,"published_at": string | null,"registration_deadline": string | null,"registration_mode": Database["public"]['Enums']["registration_mode"],"registration_opens_at": string | null,"slug": string,"starts_at": string,"status": Database["public"]['Enums']["event_status"],"tags": (string)[],"timezone": string,"title": string,"translations": NonNullable<Json>,"updated_at": string,"updated_by": string | null,"venue": string | null,"waitlist_count": number,"waitlist_enabled": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"allow_walk_ins"?: boolean,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"capacity"?: number | null,"category"?: string | null,"checked_in_count"?: number,"checkin_method"?: Database["public"]['Enums']["checkin_method"],"checkin_opens_minutes"?: number,"confirmed_count"?: number,"contact_email"?: string | null,"contact_name"?: string | null,"content_locale"?: Database["public"]['Enums']["app_locale"],"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_html"?: string,"ends_at": string,"group_id": string,"id"?: string,"is_full"?: never,"location_type"?: Database["public"]['Enums']["location_type"],"online_url"?: string | null,"org_id": string,"owner_id"?: string | null,"published_at"?: string | null,"registration_deadline"?: string | null,"registration_mode": Database["public"]['Enums']["registration_mode"],"registration_opens_at"?: string | null,"slug": string,"starts_at": string,"status"?: Database["public"]['Enums']["event_status"],"tags"?: (string)[],"timezone": string,"title": string,"translations"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null,"venue"?: string | null,"waitlist_count"?: number,"waitlist_enabled"?: boolean
                  }
                  Update: {
                    "address"?: string | null,"allow_walk_ins"?: boolean,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"capacity"?: number | null,"category"?: string | null,"checked_in_count"?: number,"checkin_method"?: Database["public"]['Enums']["checkin_method"],"checkin_opens_minutes"?: number,"confirmed_count"?: number,"contact_email"?: string | null,"contact_name"?: string | null,"content_locale"?: Database["public"]['Enums']["app_locale"],"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_html"?: string,"ends_at"?: string,"group_id"?: string,"id"?: string,"is_full"?: never,"location_type"?: Database["public"]['Enums']["location_type"],"online_url"?: string | null,"org_id"?: string,"owner_id"?: string | null,"published_at"?: string | null,"registration_deadline"?: string | null,"registration_mode"?: Database["public"]['Enums']["registration_mode"],"registration_opens_at"?: string | null,"slug"?: string,"starts_at"?: string,"status"?: Database["public"]['Enums']["event_status"],"tags"?: (string)[],"timezone"?: string,"title"?: string,"translations"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null,"venue"?: string | null,"waitlist_count"?: number,"waitlist_enabled"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_group_id_org_id_fkey"
      columns: ["group_id","org_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "events_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "comment": string | null,"created_at": string,"event_id": string,"id": string,"rating": number,"registration_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"rating": number,"registration_id": string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"rating"?: number,"registration_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: true
      referencedRelation: "registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"flyers": {
                  Row: {
                    "content": NonNullable<Json>,"created_at": string,"created_by": string | null,"event_id": string,"format": string,"id": string,"image_path": string | null,"locale": Database["public"]['Enums']["app_locale"],"pdf_path": string | null,"template": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"event_id": string,"format": string,"id"?: string,"image_path"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"pdf_path"?: string | null,"template": string,"updated_at"?: string
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"event_id"?: string,"format"?: string,"id"?: string,"image_path"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"pdf_path"?: string | null,"template"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flyers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flyers_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"group_moderators": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_moderators_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_moderators_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "archived_at": string | null,"color": string | null,"created_at": string,"description": string | null,"id": string,"logo_url": string | null,"name": string,"org_id": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"logo_url"?: string | null,"name": string,"org_id": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"logo_url"?: string | null,"name"?: string,"org_id"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "groups_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_groups": {
                  Row: {
                    "group_id": string,"invite_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"invite_id": string
                  }
                  Update: {
                    "group_id"?: string,"invite_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invite_groups_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invite_groups_invite_id_fkey"
      columns: ["invite_id"]
isOneToOne: false
      referencedRelation: "invites"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"full_name": string | null,"id": string,"invited_by": string | null,"locale": Database["public"]['Enums']["app_locale"],"org_id": string,"revoked_at": string | null,"role": Database["public"]['Enums']["org_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"full_name"?: string | null,"id"?: string,"invited_by"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"org_id": string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["org_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"full_name"?: string | null,"id"?: string,"invited_by"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"org_id"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["org_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"org_id"?: string,"role"?: Database["public"]['Enums']["org_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "allowed_email_domains": (string)[],"created_at": string,"default_locale": Database["public"]['Enums']["app_locale"],"default_registration_mode": Database["public"]['Enums']["registration_mode"],"group_label_plural": NonNullable<Json>,"group_label_singular": NonNullable<Json>,"id": string,"is_public": boolean,"logo_url": string | null,"name": string,"primary_color": string,"require_event_approval": boolean,"slug": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_email_domains"?: (string)[],"created_at"?: string,"default_locale"?: Database["public"]['Enums']["app_locale"],"default_registration_mode"?: Database["public"]['Enums']["registration_mode"],"group_label_plural"?: NonNullable<Json>,"group_label_singular"?: NonNullable<Json>,"id"?: string,"is_public"?: boolean,"logo_url"?: string | null,"name": string,"primary_color"?: string,"require_event_approval"?: boolean,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "allowed_email_domains"?: (string)[],"created_at"?: string,"default_locale"?: Database["public"]['Enums']["app_locale"],"default_registration_mode"?: Database["public"]['Enums']["registration_mode"],"group_label_plural"?: NonNullable<Json>,"group_label_singular"?: NonNullable<Json>,"id"?: string,"is_public"?: boolean,"logo_url"?: string | null,"name"?: string,"primary_color"?: string,"require_event_approval"?: boolean,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"email": string,"full_name": string | null,"id": string,"is_platform_admin": boolean,"locale": Database["public"]['Enums']["app_locale"] | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"email": string,"full_name"?: string | null,"id": string,"is_platform_admin"?: boolean,"locale"?: Database["public"]['Enums']["app_locale"] | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string | null,"id"?: string,"is_platform_admin"?: boolean,"locale"?: Database["public"]['Enums']["app_locale"] | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limits": {
                  Row: {
                    "count": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"registration_verifications": {
                  Row: {
                    "attempts": number,"code_hash": string,"expires_at": string,"registration_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"code_hash": string,"expires_at"?: string,"registration_id": string
                  }
                  Update: {
                    "attempts"?: number,"code_hash"?: string,"expires_at"?: string,"registration_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registration_verifications_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: true
      referencedRelation: "registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"registrations": {
                  Row: {
                    "answers": NonNullable<Json>,"cancelled_at": string | null,"created_at": string,"email": string,"event_id": string,"feedback_requested_at": string | null,"id": string,"is_walk_in": boolean,"locale": Database["public"]['Enums']["app_locale"],"name": string,"reminder_sent_at": string | null,"status": Database["public"]['Enums']["registration_status"],"token_version": number,"user_id": string | null,"verified_at": string | null,"waitlisted_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"cancelled_at"?: string | null,"created_at"?: string,"email": string,"event_id": string,"feedback_requested_at"?: string | null,"id"?: string,"is_walk_in"?: boolean,"locale"?: Database["public"]['Enums']["app_locale"],"name": string,"reminder_sent_at"?: string | null,"status": Database["public"]['Enums']["registration_status"],"token_version"?: number,"user_id"?: string | null,"verified_at"?: string | null,"waitlisted_at"?: string | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"cancelled_at"?: string | null,"created_at"?: string,"email"?: string,"event_id"?: string,"feedback_requested_at"?: string | null,"id"?: string,"is_walk_in"?: boolean,"locale"?: Database["public"]['Enums']["app_locale"],"name"?: string,"reminder_sent_at"?: string | null,"status"?: Database["public"]['Enums']["registration_status"],"token_version"?: number,"user_id"?: string | null,"verified_at"?: string | null,"waitlisted_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "registrations_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"venue_qr_secrets": {
                  Row: {
                    "event_id": string,"secret": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"secret"?: string
                  }
                  Update: {
                    "event_id"?: string,"secret"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venue_qr_secrets_event_id_fkey"
      columns: ["event_id"]
isOneToOne: true
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_email": string,"p_token_hash": string,"p_user_id": string }; Returns: string
                           },
"can_manage_event":
{ Args: { "p_event": string }; Returns: boolean
                           },
"cancel_registration":
{ Args: { "p_registration_id": string }; Returns: string
                           },
"confirm_registration":
{ Args: { "p_registration_id": string }; Returns: {
              "answers": NonNullable<Json>,
"cancelled_at": string | null,
"created_at": string,
"email": string,
"event_id": string,
"feedback_requested_at": string | null,
"id": string,
"is_walk_in": boolean,
"locale": Database["public"]['Enums']["app_locale"],
"name": string,
"reminder_sent_at": string | null,
"status": Database["public"]['Enums']["registration_status"],
"token_version": number,
"user_id": string | null,
"verified_at": string | null,
"waitlisted_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "registrations"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_registration":
{ Args: { "p_answers": Json,"p_email": string,"p_event_id": string,"p_locale": Database["public"]['Enums']["app_locale"],"p_name": string,"p_needs_verification": boolean,"p_user_id": string,"p_walk_in"?: boolean }; Returns: {
              "answers": NonNullable<Json>,
"cancelled_at": string | null,
"created_at": string,
"email": string,
"event_id": string,
"feedback_requested_at": string | null,
"id": string,
"is_walk_in": boolean,
"locale": Database["public"]['Enums']["app_locale"],
"name": string,
"reminder_sent_at": string | null,
"status": Database["public"]['Enums']["registration_status"],
"token_version": number,
"user_id": string | null,
"verified_at": string | null,
"waitlisted_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "registrations"
        isOneToOne: true
        isSetofReturn: false
      } },
"event_analytics":
{ Args: { "p_event": string }; Returns: Json
                           },
"event_meaningful_change":
{ Args: { "n": Omit<Database["public"]['Tables']["events"]['Row'], Database["public"]['Tables']["events"]['ComputedFields']>,"o": Omit<Database["public"]['Tables']["events"]['Row'], Database["public"]['Tables']["events"]['ComputedFields']> }; Returns: boolean
                           },
"hit_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"is_event_comoderator":
{ Args: { "p_event": string }; Returns: boolean
                           },
"is_event_public":
{ Args: { "p_event": string }; Returns: boolean
                           },
"is_group_moderator":
{ Args: { "p_group": string }; Returns: boolean
                           },
"is_org_admin":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_org_public":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_org_staff":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"org_analytics":
{ Args: { "p_from": string,"p_org": string }; Returns: Json
                           },
"perform_check_in":
{ Args: { "p_by": string,"p_event_id": string,"p_method": Database["public"]['Enums']["checkin_source"],"p_registration_id": string }; Returns: string
                           },
"remove_moderator":
{ Args: { "p_new_owner": string,"p_org": string,"p_user": string }; Returns: undefined
                           },
"try_uuid":
{ Args: { "p": string }; Returns: string
                           }
          }
          Enums: {
            "app_locale": "en"|"fr","checkin_method": "ticket"|"venue"|"both","checkin_source": "ticket"|"venue"|"manual","email_status": "queued"|"sending"|"sent"|"failed"|"skipped","event_status": "draft"|"pending_approval"|"published"|"completed"|"cancelled","location_type": "in_person"|"online"|"hybrid","org_role": "admin"|"moderator","question_type": "short_text"|"long_text"|"single_choice"|"multiple_choice"|"checkbox"|"number","registration_mode": "members_only"|"email_verified"|"open","registration_status": "pending_verification"|"confirmed"|"waitlisted"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_locale": ["en", "fr"],"checkin_method": ["ticket", "venue", "both"],"checkin_source": ["ticket", "venue", "manual"],"email_status": ["queued", "sending", "sent", "failed", "skipped"],"event_status": ["draft", "pending_approval", "published", "completed", "cancelled"],"location_type": ["in_person", "online", "hybrid"],"org_role": ["admin", "moderator"],"question_type": ["short_text", "long_text", "single_choice", "multiple_choice", "checkbox", "number"],"registration_mode": ["members_only", "email_verified", "open"],"registration_status": ["pending_verification", "confirmed", "waitlisted", "cancelled"]
          }
        }
} as const
