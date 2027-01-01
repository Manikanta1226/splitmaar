
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": Database["public"]['Enums']["activity_action"],"actor_member_id": string,"created_at": string,"entity_id": string | null,"group_id": string,"id": number,"summary": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["activity_action"],"actor_member_id": string,"created_at"?: string,"entity_id"?: string | null,"group_id": string,"id"?: never,"summary"?: NonNullable<Json>
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["activity_action"],"actor_member_id"?: string,"created_at"?: string,"entity_id"?: string | null,"group_id"?: string,"id"?: never,"summary"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_log_group_id_actor_member_id_fkey"
      columns: ["group_id","actor_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "activity_log_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"budgets": {
                  Row: {
                    "amount": number,"category_id": string | null,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"id"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"category_id"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"color": string,"created_at": string,"icon": string,"id": string,"name": string,"owner_id": string | null,"position": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"color"?: string,"created_at"?: string,"icon"?: string,"id"?: string,"name": string,"owner_id"?: string | null,"position"?: number,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"color"?: string,"created_at"?: string,"icon"?: string,"id"?: string,"name"?: string,"owner_id"?: string | null,"position"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "body": string,"created_at": string,"deleted_at": string | null,"expense_id": string,"group_id": string,"id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"deleted_at"?: string | null,"expense_id": string,"group_id": string,"id"?: string,"member_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"deleted_at"?: string | null,"expense_id"?: string,"group_id"?: string,"id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_expense_id_group_id_fkey"
      columns: ["expense_id","group_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","group_id"]
    },{
      foreignKeyName: "comments_group_id_member_id_fkey"
      columns: ["group_id","member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"expense_items": {
                  Row: {
                    "amount": number,"expense_id": string,"group_id": string,"id": string,"member_ids": (string)[],"name": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"expense_id": string,"group_id": string,"id"?: string,"member_ids": (string)[],"name": string,"position"?: number
                  }
                  Update: {
                    "amount"?: number,"expense_id"?: string,"group_id"?: string,"id"?: string,"member_ids"?: (string)[],"name"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_items_expense_id_group_id_fkey"
      columns: ["expense_id","group_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","group_id"]
    }
                  ]
                },"expense_payers": {
                  Row: {
                    "amount": number,"expense_id": string,"group_id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"expense_id": string,"group_id": string,"member_id": string
                  }
                  Update: {
                    "amount"?: number,"expense_id"?: string,"group_id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_payers_expense_id_group_id_fkey"
      columns: ["expense_id","group_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","group_id"]
    },{
      foreignKeyName: "expense_payers_group_id_member_id_fkey"
      columns: ["group_id","member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"expense_splits": {
                  Row: {
                    "amount": number,"expense_id": string,"group_id": string,"input_value": number | null,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"expense_id": string,"group_id": string,"input_value"?: number | null,"member_id": string
                  }
                  Update: {
                    "amount"?: number,"expense_id"?: string,"group_id"?: string,"input_value"?: number | null,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_splits_expense_id_group_id_fkey"
      columns: ["expense_id","group_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","group_id"]
    },{
      foreignKeyName: "expense_splits_group_id_member_id_fkey"
      columns: ["group_id","member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount": number,"category_id": string,"created_at": string,"created_by_member_id": string | null,"currency": Database["public"]['Enums']["currency_code"],"deleted_at": string | null,"description": string,"exchange_rate": number | null,"group_id": string | null,"group_recurring_id": string | null,"id": string,"original_amount": number | null,"original_currency": string | null,"owner_id": string | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"receipt_path": string | null,"recurring_id": string | null,"recurring_on": string | null,"spent_on": string,"split_method": Database["public"]['Enums']["split_method"] | null,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id": string,"created_at"?: string,"created_by_member_id"?: string | null,"currency": Database["public"]['Enums']["currency_code"],"deleted_at"?: string | null,"description"?: string,"exchange_rate"?: number | null,"group_id"?: string | null,"group_recurring_id"?: string | null,"id": string,"original_amount"?: number | null,"original_currency"?: string | null,"owner_id"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"receipt_path"?: string | null,"recurring_id"?: string | null,"recurring_on"?: string | null,"spent_on": string,"split_method"?: Database["public"]['Enums']["split_method"] | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "amount"?: number,"category_id"?: string,"created_at"?: string,"created_by_member_id"?: string | null,"currency"?: Database["public"]['Enums']["currency_code"],"deleted_at"?: string | null,"description"?: string,"exchange_rate"?: number | null,"group_id"?: string | null,"group_recurring_id"?: string | null,"id"?: string,"original_amount"?: number | null,"original_currency"?: string | null,"owner_id"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"receipt_path"?: string | null,"recurring_id"?: string | null,"recurring_on"?: string | null,"spent_on"?: string,"split_method"?: Database["public"]['Enums']["split_method"] | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_group_id_created_by_member_id_fkey"
      columns: ["group_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "expenses_group_id_currency_fkey"
      columns: ["group_id","currency"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id","currency"]
    },{
      foreignKeyName: "expenses_group_recurring_id_group_id_fkey"
      columns: ["group_recurring_id","group_id"]
isOneToOne: false
      referencedRelation: "group_recurring"
      referencedColumns: ["id","group_id"]
    },{
      foreignKeyName: "expenses_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_recurring_id_fkey"
      columns: ["recurring_id"]
isOneToOne: false
      referencedRelation: "recurring_expenses"
      referencedColumns: ["id"]
    }
                  ]
                },"group_invites": {
                  Row: {
                    "claim_member_id": string | null,"code": string,"created_at": string,"created_by_member_id": string,"expires_at": string,"group_id": string,"id": string,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claim_member_id"?: string | null,"code": string,"created_at"?: string,"created_by_member_id": string,"expires_at"?: string,"group_id": string,"id"?: string,"revoked_at"?: string | null
                  }
                  Update: {
                    "claim_member_id"?: string | null,"code"?: string,"created_at"?: string,"created_by_member_id"?: string,"expires_at"?: string,"group_id"?: string,"id"?: string,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_invites_group_id_claim_member_id_fkey"
      columns: ["group_id","claim_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "group_invites_group_id_created_by_member_id_fkey"
      columns: ["group_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "group_invites_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "created_at": string,"display_name": string,"group_id": string,"id": string,"last_read_activity_id": number,"left_at": string | null,"role": Database["public"]['Enums']["member_role"],"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"group_id": string,"id"?: string,"last_read_activity_id"?: number,"left_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"group_id"?: string,"id"?: string,"last_read_activity_id"?: number,"left_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_recurring": {
                  Row: {
                    "created_at": string,"created_by_member_id": string,"frequency": Database["public"]['Enums']["recurrence"],"group_id": string,"id": string,"next_on": string,"start_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member_id": string,"frequency": Database["public"]['Enums']["recurrence"],"group_id": string,"id": string,"next_on": string,"start_on": string
                  }
                  Update: {
                    "created_at"?: string,"created_by_member_id"?: string,"frequency"?: Database["public"]['Enums']["recurrence"],"group_id"?: string,"id"?: string,"next_on"?: string,"start_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_recurring_group_id_created_by_member_id_fkey"
      columns: ["group_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "group_recurring_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "archived_at": string | null,"budget": number | null,"budget_until": string | null,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"id": string,"name": string,"simplify_debts": boolean,"type": Database["public"]['Enums']["group_type"],"updated_at": string,"usual_split": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"budget"?: number | null,"budget_until"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"id"?: string,"name": string,"simplify_debts"?: boolean,"type"?: Database["public"]['Enums']["group_type"],"updated_at"?: string,"usual_split"?: Json | null
                  }
                  Update: {
                    "archived_at"?: string | null,"budget"?: number | null,"budget_until"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"id"?: string,"name"?: string,"simplify_debts"?: boolean,"type"?: Database["public"]['Enums']["group_type"],"updated_at"?: string,"usual_split"?: Json | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar": string | null,"created_at": string,"default_currency": Database["public"]['Enums']["currency_code"],"display_name": string,"id": string,"updated_at": string,"upi_id": string | null,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar"?: string | null,"created_at"?: string,"default_currency"?: Database["public"]['Enums']["currency_code"],"display_name": string,"id": string,"updated_at"?: string,"upi_id"?: string | null,"username"?: string | null
                  }
                  Update: {
                    "avatar"?: string | null,"created_at"?: string,"default_currency"?: Database["public"]['Enums']["currency_code"],"display_name"?: string,"id"?: string,"updated_at"?: string,"upi_id"?: string | null,"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"recurring_expenses": {
                  Row: {
                    "active": boolean,"amount": number,"category_id": string,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"description": string,"end_on": string | null,"frequency": Database["public"]['Enums']["recurrence"],"id": string,"next_on": string,"payment_method": Database["public"]['Enums']["payment_method"] | null,"start_on": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"amount": number,"category_id": string,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"description"?: string,"end_on"?: string | null,"frequency": Database["public"]['Enums']["recurrence"],"id"?: string,"next_on": string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"start_on": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"amount"?: number,"category_id"?: string,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"description"?: string,"end_on"?: string | null,"frequency"?: Database["public"]['Enums']["recurrence"],"id"?: string,"next_on"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"start_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_expenses_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recurring_expenses_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"settlements": {
                  Row: {
                    "amount": number,"created_at": string,"created_by_member_id": string,"currency": Database["public"]['Enums']["currency_code"],"deleted_at": string | null,"from_member_id": string,"group_id": string,"id": string,"method": Database["public"]['Enums']["settlement_method"],"note": string,"settled_on": string,"to_member_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by_member_id": string,"currency": Database["public"]['Enums']["currency_code"],"deleted_at"?: string | null,"from_member_id": string,"group_id": string,"id": string,"method": Database["public"]['Enums']["settlement_method"],"note"?: string,"settled_on": string,"to_member_id": string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by_member_id"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"deleted_at"?: string | null,"from_member_id"?: string,"group_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["settlement_method"],"note"?: string,"settled_on"?: string,"to_member_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlements_group_id_created_by_member_id_fkey"
      columns: ["group_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "settlements_group_id_currency_fkey"
      columns: ["group_id","currency"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id","currency"]
    },{
      foreignKeyName: "settlements_group_id_from_member_id_fkey"
      columns: ["group_id","from_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "settlements_group_id_to_member_id_fkey"
      columns: ["group_id","to_member_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_comment":
{ Args: { "p_body": string,"p_expense_id": string,"p_id": string }; Returns: undefined
                           },
"add_guest":
{ Args: { "p_group_id": string,"p_id": string,"p_name": string }; Returns: undefined
                           },
"create_group":
{ Args: { "p_currency": Database["public"]['Enums']["currency_code"],"p_id": string,"p_name": string,"p_type": Database["public"]['Enums']["group_type"] }; Returns: undefined
                           },
"create_invite":
{ Args: { "p_claim_member_id"?: string,"p_group_id": string }; Returns: {
              "code": string,"expires_at": string
            }[]
                           },
"daily_spending":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "amount": number,"category_id": string,"currency": Database["public"]['Enums']["currency_code"],"spent_on": string
            }[]
                           },
"delete_comment":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_expense":
{ Args: { "p_id": string,"p_version": number }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_settlement":
{ Args: { "p_id": string }; Returns: undefined
                           },
"export_spending":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "category": string,"currency": Database["public"]['Enums']["currency_code"],"description": string,"group_name": string,"in_group": boolean,"my_share": number,"payment_method": Database["public"]['Enums']["payment_method"],"spent_on": string,"total": number
            }[]
                           },
"generate_recurring":
{ Args: { "p_today": string }; Returns: number
                           },
"group_balances":
{ Args: { "p_group_id": string }; Returns: {
              "balance": number,"member_id": string
            }[]
                           },
"group_debts":
{ Args: { "p_group_id": string }; Returns: {
              "amount": number,"from_member_id": string,"to_member_id": string
            }[]
                           },
"group_repeats":
{ Args: { "p_group_id"?: string }; Returns: {
              "amount": number,"category_id": string,"currency": Database["public"]['Enums']["currency_code"],"description": string,"expense_id": string,"frequency": Database["public"]['Enums']["recurrence"],"group_id": string,"group_name": string,"id": string,"is_deleted": boolean,"is_paused": boolean,"my_share": number,"next_on": string
            }[]
                           },
"group_stats":
{ Args: { "p_group_id": string }; Returns: Json
                           },
"import_records":
{ Args: { "p_expenses"?: Json,"p_group_id": string,"p_payments"?: Json }; Returns: number
                           },
"join_group":
{ Args: { "p_code": string }; Returns: string
                           },
"login_email":
{ Args: { "p_password": string,"p_username": string }; Returns: string
                           },
"mark_read":
{ Args: { "p_group_id"?: string,"p_up_to"?: number }; Returns: undefined
                           },
"monthly_spending":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "amount": number,"category_id": string,"currency": Database["public"]['Enums']["currency_code"],"month": string
            }[]
                           },
"my_circle":
{ Args: Record<PropertyKey, never>; Returns: {
              "currency": Database["public"]['Enums']["currency_code"],"debts": Json,"group_id": string,"is_archived": boolean,"members": Json,"my_member_id": string,"name": string,"simplify_debts": boolean,"type": Database["public"]['Enums']["group_type"]
            }[]
                           },
"my_groups":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"balance": number,"currency": Database["public"]['Enums']["currency_code"],"id": string,"member_count": number,"name": string,"type": Database["public"]['Enums']["group_type"],"unread": number
            }[]
                           },
"my_notifications":
{ Args: { "p_before_id"?: number }; Returns: {
              "action": Database["public"]['Enums']["activity_action"],"actor_avatar": string,"actor_member_id": string,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"entity_id": string,"group_id": string,"group_name": string,"id": number,"is_unread": boolean,"my_member_id": string,"names": Json,"summary": Json
            }[]
                           },
"ping":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"preview_invite":
{ Args: { "p_code": string }; Returns: {
              "group_id": string,"group_name": string,"group_type": Database["public"]['Enums']["group_type"],"guest_name": string,"is_member": boolean,"member_count": number
            }[]
                           },
"record_settlement":
{ Args: { "p_amount": number,"p_from_member_id": string,"p_group_id": string,"p_id": string,"p_method": Database["public"]['Enums']["settlement_method"],"p_note"?: string,"p_settled_on": string,"p_to_member_id": string }; Returns: undefined
                           },
"record_settlements":
{ Args: { "p_payments": Json }; Returns: undefined
                           },
"remind":
{ Args: { "p_member_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_member_id": string }; Returns: undefined
                           },
"repeat_expense":
{ Args: { "p_expense_id": string,"p_frequency": Database["public"]['Enums']["recurrence"],"p_id": string,"p_today": string }; Returns: undefined
                           },
"restore_expense":
{ Args: { "p_id": string }; Returns: undefined
                           },
"restore_settlement":
{ Args: { "p_id": string }; Returns: undefined
                           },
"revoke_invites":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"save_group_expense":
{ Args: { "p_amount": number,"p_category_id": string,"p_description": string,"p_exchange_rate"?: number,"p_group_id": string,"p_id": string,"p_items"?: Json,"p_original_amount"?: number,"p_original_currency"?: string,"p_payers": Json,"p_receipt_path"?: string,"p_spent_on": string,"p_split_method": Database["public"]['Enums']["split_method"],"p_splits": Json,"p_version"?: number }; Returns: number
                           },
"save_personal_expense":
{ Args: { "p_amount": number,"p_category_id": string,"p_currency": Database["public"]['Enums']["currency_code"],"p_description"?: string,"p_id": string,"p_payment_method"?: Database["public"]['Enums']["payment_method"],"p_spent_on": string,"p_version"?: number }; Returns: number
                           },
"set_group_budget":
{ Args: { "p_amount"?: number,"p_group_id": string,"p_until"?: string }; Returns: undefined
                           },
"set_usual_split":
{ Args: { "p_group_id": string,"p_split"?: Json }; Returns: undefined
                           },
"stop_repeating":
{ Args: { "p_expense_id": string }; Returns: undefined
                           },
"update_group":
{ Args: { "p_archived"?: boolean,"p_currency"?: Database["public"]['Enums']["currency_code"],"p_group_id": string,"p_name"?: string,"p_simplify_debts"?: boolean,"p_type"?: Database["public"]['Enums']["group_type"] }; Returns: undefined
                           }
          }
          Enums: {
            "activity_action": "group_created"|"group_updated"|"member_joined"|"member_left"|"member_removed"|"guest_added"|"guest_claimed"|"expense_added"|"expense_edited"|"expense_deleted"|"settlement_added"|"settlement_deleted"|"comment_added"|"expense_restored"|"settlement_restored"|"expenses_imported"|"repeat_started"|"repeat_stopped"|"reminder_sent","currency_code": "INR"|"USD"|"EUR"|"GBP"|"AED"|"SGD","group_type": "trip"|"home"|"couple"|"other","member_role": "owner"|"member","payment_method": "cash"|"upi"|"card"|"bank"|"other","recurrence": "weekly"|"monthly","settlement_method": "cash"|"upi"|"bank"|"other","split_method": "equal"|"exact"|"percentage"|"shares"|"itemised"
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
            "activity_action": ["group_created", "group_updated", "member_joined", "member_left", "member_removed", "guest_added", "guest_claimed", "expense_added", "expense_edited", "expense_deleted", "settlement_added", "settlement_deleted", "comment_added", "expense_restored", "settlement_restored", "expenses_imported", "repeat_started", "repeat_stopped", "reminder_sent"],"currency_code": ["INR", "USD", "EUR", "GBP", "AED", "SGD"],"group_type": ["trip", "home", "couple", "other"],"member_role": ["owner", "member"],"payment_method": ["cash", "upi", "card", "bank", "other"],"recurrence": ["weekly", "monthly"],"settlement_method": ["cash", "upi", "bank", "other"],"split_method": ["equal", "exact", "percentage", "shares", "itemised"]
          }
        }
} as const
