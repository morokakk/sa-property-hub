export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      accountant_engagements: {
        Row: {
          accountant_email: string
          accountant_user_id: string | null
          allow_exports: boolean
          created_at: string
          expires_at: string | null
          firm_label: string | null
          id: string
          invite_token: string | null
          owner_user_id: string
          revoked_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          accountant_email: string
          accountant_user_id?: string | null
          allow_exports?: boolean
          created_at?: string
          expires_at?: string | null
          firm_label?: string | null
          id?: string
          invite_token?: string | null
          owner_user_id: string
          revoked_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accountant_email?: string
          accountant_user_id?: string | null
          allow_exports?: boolean
          created_at?: string
          expires_at?: string | null
          firm_label?: string | null
          id?: string
          invite_token?: string | null
          owner_user_id?: string
          revoked_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      accountant_queries_and_activity: {
        Row: {
          actor_user_id: string
          body: string | null
          cleared_at: string | null
          created_at: string
          engagement_id: string
          entity_id: string | null
          entity_label: string | null
          entity_type: string | null
          id: string
          kind: string
          owner_replied_at: string | null
          owner_reply: string | null
          owner_user_id: string
          payload: Json
          status: string
          tax_year: string | null
          title: string
        }
        Insert: {
          actor_user_id: string
          body?: string | null
          cleared_at?: string | null
          created_at?: string
          engagement_id: string
          entity_id?: string | null
          entity_label?: string | null
          entity_type?: string | null
          id?: string
          kind: string
          owner_replied_at?: string | null
          owner_reply?: string | null
          owner_user_id: string
          payload?: Json
          status?: string
          tax_year?: string | null
          title: string
        }
        Update: {
          actor_user_id?: string
          body?: string | null
          cleared_at?: string | null
          created_at?: string
          engagement_id?: string
          entity_id?: string | null
          entity_label?: string | null
          entity_type?: string | null
          id?: string
          kind?: string
          owner_replied_at?: string | null
          owner_reply?: string | null
          owner_user_id?: string
          payload?: Json
          status?: string
          tax_year?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "accountant_queries_and_activity_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "accountant_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      auction_listings: {
        Row: {
          attorney_contact: string | null
          auction_channel: string
          auction_date: string
          auction_time: string | null
          auction_venue: string | null
          case_or_master_ref: string | null
          city_suburb: string
          created_at: string
          dedupe_key: string
          erf_or_scheme_desc: string | null
          est_monthly_rent_zar: number | null
          est_omv_zar: number | null
          extent_sqm: number
          gazette_number: string
          gazette_pdf_name: string | null
          gazette_pub_date: string | null
          guarantee_days: number
          id: string
          improvements_summary: string | null
          known_arrears_zar: number
          physical_address: string
          property_type: string
          province: string
          registration_fee_zar: number
          reserve_price_zar: number
          reserve_status: string
          sheriff_or_auctioneer: string
          sync_status: string
          updated_at: string
        }
        Insert: {
          attorney_contact?: string | null
          auction_channel: string
          auction_date: string
          auction_time?: string | null
          auction_venue?: string | null
          case_or_master_ref?: string | null
          city_suburb: string
          created_at?: string
          dedupe_key: string
          erf_or_scheme_desc?: string | null
          est_monthly_rent_zar?: number | null
          est_omv_zar?: number | null
          extent_sqm?: number
          gazette_number: string
          gazette_pdf_name?: string | null
          gazette_pub_date?: string | null
          guarantee_days?: number
          id?: string
          improvements_summary?: string | null
          known_arrears_zar?: number
          physical_address: string
          property_type: string
          province: string
          registration_fee_zar?: number
          reserve_price_zar?: number
          reserve_status: string
          sheriff_or_auctioneer: string
          sync_status?: string
          updated_at?: string
        }
        Update: {
          attorney_contact?: string | null
          auction_channel?: string
          auction_date?: string
          auction_time?: string | null
          auction_venue?: string | null
          case_or_master_ref?: string | null
          city_suburb?: string
          created_at?: string
          dedupe_key?: string
          erf_or_scheme_desc?: string | null
          est_monthly_rent_zar?: number | null
          est_omv_zar?: number | null
          extent_sqm?: number
          gazette_number?: string
          gazette_pdf_name?: string | null
          gazette_pub_date?: string | null
          guarantee_days?: number
          id?: string
          improvements_summary?: string | null
          known_arrears_zar?: number
          physical_address?: string
          property_type?: string
          province?: string
          registration_fee_zar?: number
          reserve_price_zar?: number
          reserve_status?: string
          sheriff_or_auctioneer?: string
          sync_status?: string
          updated_at?: string
        }
        Relationships: []
      }
      boq_items: {
        Row: {
          actual_cash_outflow_zar: number | null
          actual_cost_zar: number
          baseline_total_zar: number
          baseline_unit_cost_zar: number
          category: string
          commercial_retail_value_zar: number | null
          created_at: string
          flip_id: string
          id: string
          invoice_ref: string | null
          is_sponsored_or_barter: boolean | null
          item_description: string
          milestone_phase: string | null
          quantity: number
          retention_percent: number | null
          status: string
          supplier_or_contractor: string
          unit: string
          updated_at: string
          user_id: string
          variance_zar: number
        }
        Insert: {
          actual_cash_outflow_zar?: number | null
          actual_cost_zar?: number
          baseline_total_zar?: number
          baseline_unit_cost_zar?: number
          category: string
          commercial_retail_value_zar?: number | null
          created_at?: string
          flip_id: string
          id?: string
          invoice_ref?: string | null
          is_sponsored_or_barter?: boolean | null
          item_description: string
          milestone_phase?: string | null
          quantity?: number
          retention_percent?: number | null
          status?: string
          supplier_or_contractor?: string
          unit?: string
          updated_at?: string
          user_id?: string
          variance_zar?: number
        }
        Update: {
          actual_cash_outflow_zar?: number | null
          actual_cost_zar?: number
          baseline_total_zar?: number
          baseline_unit_cost_zar?: number
          category?: string
          commercial_retail_value_zar?: number | null
          created_at?: string
          flip_id?: string
          id?: string
          invoice_ref?: string | null
          is_sponsored_or_barter?: boolean | null
          item_description?: string
          milestone_phase?: string | null
          quantity?: number
          retention_percent?: number | null
          status?: string
          supplier_or_contractor?: string
          unit?: string
          updated_at?: string
          user_id?: string
          variance_zar?: number
        }
        Relationships: [
          {
            foreignKeyName: "boq_items_flip_id_fkey"
            columns: ["user_id", "flip_id"]
            isOneToOne: false
            referencedRelation: "flips"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      developments: {
        Row: {
          acquisition_costs_zar: number
          address: string
          approvals: Json
          boq_items: Json
          budgeted_hard_cost_per_sqm_zar: number
          city: string
          comments_ledger: Json | null
          compliance: Json | null
          construction_months: number
          contingency_percent: number
          created_at: string
          current_phase: string
          development_facility_drawn_zar: number
          development_facility_limit_zar: number
          development_facility_repaid_zar: number
          development_type: string
          drive_vault: Json | null
          id: string
          investment_node_id: string | null
          is_deferred_land_payment_laa: boolean | null
          is_vat_registered_developer: boolean
          land_purchase_price_zar: number
          linked_funding_source_id: string | null
          monthly_construction_holding_burn_zar: number
          monthly_pre_approval_holding_burn_zar: number
          notes: string | null
          pre_approval_months: number
          pre_sales_hurdle_percent: number
          province: string | null
          sec118_arrears_zar: number
          sell_down_months: number
          senior_jv_partner_name: string | null
          share_token: string | null
          soft_costs: Json
          tax_entity_type: string | null
          title: string
          total_buildable_area_sqm: number
          units: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          acquisition_costs_zar?: number
          address?: string
          approvals?: Json
          boq_items?: Json
          budgeted_hard_cost_per_sqm_zar?: number
          city?: string
          comments_ledger?: Json | null
          compliance?: Json | null
          construction_months?: number
          contingency_percent?: number
          created_at?: string
          current_phase?: string
          development_facility_drawn_zar?: number
          development_facility_limit_zar?: number
          development_facility_repaid_zar?: number
          development_type?: string
          drive_vault?: Json | null
          id?: string
          investment_node_id?: string | null
          is_deferred_land_payment_laa?: boolean | null
          is_vat_registered_developer?: boolean
          land_purchase_price_zar?: number
          linked_funding_source_id?: string | null
          monthly_construction_holding_burn_zar?: number
          monthly_pre_approval_holding_burn_zar?: number
          notes?: string | null
          pre_approval_months?: number
          pre_sales_hurdle_percent?: number
          province?: string | null
          sec118_arrears_zar?: number
          sell_down_months?: number
          senior_jv_partner_name?: string | null
          share_token?: string | null
          soft_costs?: Json
          tax_entity_type?: string | null
          title: string
          total_buildable_area_sqm?: number
          units?: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          acquisition_costs_zar?: number
          address?: string
          approvals?: Json
          boq_items?: Json
          budgeted_hard_cost_per_sqm_zar?: number
          city?: string
          comments_ledger?: Json | null
          compliance?: Json | null
          construction_months?: number
          contingency_percent?: number
          created_at?: string
          current_phase?: string
          development_facility_drawn_zar?: number
          development_facility_limit_zar?: number
          development_facility_repaid_zar?: number
          development_type?: string
          drive_vault?: Json | null
          id?: string
          investment_node_id?: string | null
          is_deferred_land_payment_laa?: boolean | null
          is_vat_registered_developer?: boolean
          land_purchase_price_zar?: number
          linked_funding_source_id?: string | null
          monthly_construction_holding_burn_zar?: number
          monthly_pre_approval_holding_burn_zar?: number
          notes?: string | null
          pre_approval_months?: number
          pre_sales_hurdle_percent?: number
          province?: string | null
          sec118_arrears_zar?: number
          sell_down_months?: number
          senior_jv_partner_name?: string | null
          share_token?: string | null
          soft_costs?: Json
          tax_entity_type?: string | null
          title?: string
          total_buildable_area_sqm?: number
          units?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      flips: {
        Row: {
          acquisition_costs_zar: number | null
          actual_sale_price_zar: number | null
          address: string
          agm_date: string | null
          baseline_renovation_budget_zar: number | null
          bond_payment_effective_date: string | null
          capital_raised_zar: number | null
          city: string
          co_funders_notes: string | null
          coc_checklist: Json
          converted_to_rental_id: string | null
          created_at: string
          current_phase: string | null
          draw_schedule: Json
          drive_vault: Json
          estimated_duration_months: number | null
          exit_commission_percent: number | null
          exit_notes: string | null
          exit_strategy: string | null
          floor_area_sqm: number | null
          funding_required_zar: number | null
          id: string
          investment_node_id: string | null
          linked_funding_ids: string[]
          monthly_bond_payment_zar: number | null
          monthly_holding_cost_zar: number | null
          monthly_levies_zar: number | null
          monthly_other_holding_cost_zar: number | null
          monthly_rates_taxes_zar: number | null
          municipal_clearance: Json
          municipal_valuation_zar: number | null
          net_cash_proceeds_zar: number | null
          notes: string | null
          number_of_units: number | null
          occupant_risk: Json | null
          primary_funder_contact: string | null
          primary_funder_name: string | null
          primary_funder_type: string | null
          project_strategy: string | null
          promised_payout_schedule: string | null
          promised_return_rate_percent: number | null
          promised_return_type: string | null
          property_type: string | null
          province: string | null
          purchase_date: string | null
          purchase_price_zar: number | null
          security_offered: string | null
          sold_date: string | null
          source: string | null
          status: string
          strategy: string | null
          target_completion_date: string | null
          target_exit_price_zar: number | null
          tax_entity_type: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          acquisition_costs_zar?: number | null
          actual_sale_price_zar?: number | null
          address?: string
          agm_date?: string | null
          baseline_renovation_budget_zar?: number | null
          bond_payment_effective_date?: string | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          coc_checklist?: Json
          converted_to_rental_id?: string | null
          created_at?: string
          current_phase?: string | null
          draw_schedule?: Json
          drive_vault?: Json
          estimated_duration_months?: number | null
          exit_commission_percent?: number | null
          exit_notes?: string | null
          exit_strategy?: string | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          id?: string
          investment_node_id?: string | null
          linked_funding_ids?: string[]
          monthly_bond_payment_zar?: number | null
          monthly_holding_cost_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_other_holding_cost_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          municipal_clearance?: Json
          municipal_valuation_zar?: number | null
          net_cash_proceeds_zar?: number | null
          notes?: string | null
          number_of_units?: number | null
          occupant_risk?: Json | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          project_strategy?: string | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_date?: string | null
          purchase_price_zar?: number | null
          security_offered?: string | null
          sold_date?: string | null
          source?: string | null
          status?: string
          strategy?: string | null
          target_completion_date?: string | null
          target_exit_price_zar?: number | null
          tax_entity_type?: string | null
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          acquisition_costs_zar?: number | null
          actual_sale_price_zar?: number | null
          address?: string
          agm_date?: string | null
          baseline_renovation_budget_zar?: number | null
          bond_payment_effective_date?: string | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          coc_checklist?: Json
          converted_to_rental_id?: string | null
          created_at?: string
          current_phase?: string | null
          draw_schedule?: Json
          drive_vault?: Json
          estimated_duration_months?: number | null
          exit_commission_percent?: number | null
          exit_notes?: string | null
          exit_strategy?: string | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          id?: string
          investment_node_id?: string | null
          linked_funding_ids?: string[]
          monthly_bond_payment_zar?: number | null
          monthly_holding_cost_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_other_holding_cost_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          municipal_clearance?: Json
          municipal_valuation_zar?: number | null
          net_cash_proceeds_zar?: number | null
          notes?: string | null
          number_of_units?: number | null
          occupant_risk?: Json | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          project_strategy?: string | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_date?: string | null
          purchase_price_zar?: number | null
          security_offered?: string | null
          sold_date?: string | null
          source?: string | null
          status?: string
          strategy?: string | null
          target_completion_date?: string | null
          target_exit_price_zar?: number | null
          tax_entity_type?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      funding_sources: {
        Row: {
          capital_amount_zar: number
          contact_person: string | null
          created_at: string
          delay_extension_days: number | null
          delay_notes: string | null
          disbursement_date: string
          drawn_amount_zar: number | null
          email_phone: string
          entity_or_contact: string
          funding_type: string
          id: string
          last_payment_reference: string | null
          lender_name: string
          linked_deal_id: string | null
          linked_deal_name: string | null
          maturity_date: string
          notes: string | null
          original_maturity_date: string | null
          payment_schedule: string
          return_rate_percent: number
          return_terms_type: string
          security_offered: string | null
          status: string
          total_interest_paid_zar: number | null
          total_repaid_zar: number
          tranches: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          capital_amount_zar?: number
          contact_person?: string | null
          created_at?: string
          delay_extension_days?: number | null
          delay_notes?: string | null
          disbursement_date?: string
          drawn_amount_zar?: number | null
          email_phone?: string
          entity_or_contact?: string
          funding_type: string
          id?: string
          last_payment_reference?: string | null
          lender_name: string
          linked_deal_id?: string | null
          linked_deal_name?: string | null
          maturity_date?: string
          notes?: string | null
          original_maturity_date?: string | null
          payment_schedule?: string
          return_rate_percent?: number
          return_terms_type?: string
          security_offered?: string | null
          status?: string
          total_interest_paid_zar?: number | null
          total_repaid_zar?: number
          tranches?: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          capital_amount_zar?: number
          contact_person?: string | null
          created_at?: string
          delay_extension_days?: number | null
          delay_notes?: string | null
          disbursement_date?: string
          drawn_amount_zar?: number | null
          email_phone?: string
          entity_or_contact?: string
          funding_type?: string
          id?: string
          last_payment_reference?: string | null
          lender_name?: string
          linked_deal_id?: string | null
          linked_deal_name?: string | null
          maturity_date?: string
          notes?: string | null
          original_maturity_date?: string | null
          payment_schedule?: string
          return_rate_percent?: number
          return_terms_type?: string
          security_offered?: string | null
          status?: string
          total_interest_paid_zar?: number | null
          total_repaid_zar?: number
          tranches?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          address: string
          agency_vat_applicable: boolean | null
          agm_date: string | null
          amenity_scorecard: Json | null
          ancillary_incomes: Json | null
          annual_capital_growth_percent: number | null
          annual_expense_inflation_percent: number | null
          annual_insurance_zar: number | null
          annual_rental_escalation_percent: number | null
          auction_date?: string | null
          auction_registration_fee_zar?: number | null
          auction_reserve_price_zar?: number | null
          auctioneer_commission_zar: number | null
          bond_ltv: number | null
          bond_term_years: number | null
          built_in_equity_percent: number | null
          built_in_equity_zar: number | null
          cap_rate: number | null
          capital_raised_zar: number | null
          city: string
          co_funders_notes: string | null
          costs: Json | null
          created_at: string
          custom_bond_reg_zar: number | null
          custom_conveyancing_zar: number | null
          custom_transfer_duty_zar: number | null
          deposit_zar: number | null
          drive_vault: Json | null
          estimated_rehab_cost_zar: number | null
          exit_commission_percent: number | null
          extra_monthly_payment_zar: number | null
          floor_area_sqm?: number | null
          funding_required_zar: number | null
          gross_yield: number | null
          holding_period_months: number | null
          id: string
          investment_node_id: string | null
          initial_capital_required_zar: number | null
          interest_rate_margin: number | null
          interest_rate_percent: number | null
          is_no_reserve_auction?: boolean | null
          is_vat_inclusive_developer_sale?: boolean | null
          loan_term_years: number | null
          loan_to_value_percent: number | null
          management_fee_percent: number | null
          monthly_bond_payment_zar: number | null
          monthly_cash_flow_zar: number | null
          monthly_communal_services_zar: number | null
          monthly_holding_cost_zar: number | null
          monthly_levies_zar: number | null
          monthly_maintenance_reserve_zar?: number | null
          monthly_other_holding_cost_zar: number | null
          monthly_prepaid_vending_fee_zar?: number | null
          monthly_rates_taxes_zar: number | null
          monthly_rental_estimate_zar: number | null
          municipal_arrears_zar: number | null
          net_roi: number | null
          notes: string | null
          number_of_units?: number | null
          occupant_risk: Json | null
          open_market_value_zar: number | null
          pass_notes: string | null
          pass_reason: string | null
          passed_at: string | null
          primary_funder_contact: string | null
          primary_funder_name: string | null
          primary_funder_type: string | null
          private_auction_commission_percent?: number | null
          projected_flip_net_profit_zar: number | null
          projected_flip_roi: number | null
          promised_payout_schedule: string | null
          promised_return_rate_percent: number | null
          promised_return_type: string | null
          property_type: string | null
          province: string | null
          purchase_price_zar: number | null
          section_13sex: Json | null
          security_offered: string | null
          sheriff_office?: string | null
          sheriff_vat_registered?: boolean | null
          source: string | null
          status: string
          strategy: string | null
          target_exit_price_zar: number | null
          tenant_placement_fee_percent?: number | null
          title: string
          updated_at: string
          use_unknown_arrears_buffer?: boolean | null
          user_id: string
          vacancy_rate_percent: number | null
          vat_exempt_agent: boolean | null
        }
        Insert: {
          address?: string
          agency_vat_applicable?: boolean | null
          agm_date?: string | null
          amenity_scorecard?: Json | null
          ancillary_incomes?: Json | null
          annual_capital_growth_percent?: number | null
          annual_expense_inflation_percent?: number | null
          annual_insurance_zar?: number | null
          annual_rental_escalation_percent?: number | null
          auction_date?: string | null
          auction_registration_fee_zar?: number | null
          auction_reserve_price_zar?: number | null
          auctioneer_commission_zar?: number | null
          bond_ltv?: number | null
          bond_term_years?: number | null
          built_in_equity_percent?: number | null
          built_in_equity_zar?: number | null
          cap_rate?: number | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          costs?: Json | null
          created_at?: string
          custom_bond_reg_zar?: number | null
          custom_conveyancing_zar?: number | null
          custom_transfer_duty_zar?: number | null
          deposit_zar?: number | null
          drive_vault?: Json | null
          estimated_rehab_cost_zar?: number | null
          exit_commission_percent?: number | null
          extra_monthly_payment_zar?: number | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          gross_yield?: number | null
          holding_period_months?: number | null
          id?: string
          investment_node_id?: string | null
          initial_capital_required_zar?: number | null
          interest_rate_margin?: number | null
          interest_rate_percent?: number | null
          is_no_reserve_auction?: boolean | null
          is_vat_inclusive_developer_sale?: boolean | null
          loan_term_years?: number | null
          loan_to_value_percent?: number | null
          management_fee_percent?: number | null
          monthly_bond_payment_zar?: number | null
          monthly_cash_flow_zar?: number | null
          monthly_communal_services_zar?: number | null
          monthly_holding_cost_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_maintenance_reserve_zar?: number | null
          monthly_other_holding_cost_zar?: number | null
          monthly_prepaid_vending_fee_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          monthly_rental_estimate_zar?: number | null
          municipal_arrears_zar?: number | null
          net_roi?: number | null
          notes?: string | null
          number_of_units?: number | null
          occupant_risk?: Json | null
          open_market_value_zar?: number | null
          pass_notes?: string | null
          pass_reason?: string | null
          passed_at?: string | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          private_auction_commission_percent?: number | null
          projected_flip_net_profit_zar?: number | null
          projected_flip_roi?: number | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_price_zar?: number | null
          section_13sex?: Json | null
          security_offered?: string | null
          sheriff_office?: string | null
          sheriff_vat_registered?: boolean | null
          source?: string | null
          status?: string
          strategy?: string | null
          target_exit_price_zar?: number | null
          tenant_placement_fee_percent?: number | null
          title: string
          updated_at?: string
          use_unknown_arrears_buffer?: boolean | null
          user_id?: string
          vacancy_rate_percent?: number | null
          vat_exempt_agent?: boolean | null
        }
        Update: {
          address?: string
          agency_vat_applicable?: boolean | null
          agm_date?: string | null
          amenity_scorecard?: Json | null
          ancillary_incomes?: Json | null
          annual_capital_growth_percent?: number | null
          annual_expense_inflation_percent?: number | null
          annual_insurance_zar?: number | null
          annual_rental_escalation_percent?: number | null
          auction_date?: string | null
          auction_registration_fee_zar?: number | null
          auction_reserve_price_zar?: number | null
          auctioneer_commission_zar?: number | null
          bond_ltv?: number | null
          bond_term_years?: number | null
          built_in_equity_percent?: number | null
          built_in_equity_zar?: number | null
          cap_rate?: number | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          costs?: Json | null
          created_at?: string
          custom_bond_reg_zar?: number | null
          custom_conveyancing_zar?: number | null
          custom_transfer_duty_zar?: number | null
          deposit_zar?: number | null
          drive_vault?: Json | null
          estimated_rehab_cost_zar?: number | null
          exit_commission_percent?: number | null
          extra_monthly_payment_zar?: number | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          gross_yield?: number | null
          holding_period_months?: number | null
          id?: string
          investment_node_id?: string | null
          initial_capital_required_zar?: number | null
          interest_rate_margin?: number | null
          interest_rate_percent?: number | null
          is_no_reserve_auction?: boolean | null
          is_vat_inclusive_developer_sale?: boolean | null
          loan_term_years?: number | null
          loan_to_value_percent?: number | null
          management_fee_percent?: number | null
          monthly_bond_payment_zar?: number | null
          monthly_cash_flow_zar?: number | null
          monthly_communal_services_zar?: number | null
          monthly_holding_cost_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_maintenance_reserve_zar?: number | null
          monthly_other_holding_cost_zar?: number | null
          monthly_prepaid_vending_fee_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          monthly_rental_estimate_zar?: number | null
          municipal_arrears_zar?: number | null
          net_roi?: number | null
          notes?: string | null
          number_of_units?: number | null
          occupant_risk?: Json | null
          open_market_value_zar?: number | null
          pass_notes?: string | null
          pass_reason?: string | null
          passed_at?: string | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          private_auction_commission_percent?: number | null
          projected_flip_net_profit_zar?: number | null
          projected_flip_roi?: number | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_price_zar?: number | null
          section_13sex?: Json | null
          security_offered?: string | null
          sheriff_office?: string | null
          sheriff_vat_registered?: boolean | null
          source?: string | null
          status?: string
          strategy?: string | null
          target_exit_price_zar?: number | null
          tenant_placement_fee_percent?: number | null
          title?: string
          updated_at?: string
          use_unknown_arrears_buffer?: boolean | null
          user_id?: string
          vacancy_rate_percent?: number | null
          vat_exempt_agent?: boolean | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_holder: string | null
          account_number: string | null
          account_type: string | null
          ai_settings: Json | null
          analyzer_draft: Json | null
          bank_name: string | null
          baseline_hurdle_yield_percent: number | null
          bio_summary: string | null
          branch_code: string | null
          contact_number: string | null
          created_at: string
          custom_node_benchmarks: Json | null
          default_agent_commission_percent: number | null
          default_hard_build_rate_per_sqm_zar: number | null
          default_pre_sales_hurdle_percent: number | null
          default_prime_rate_percent: number | null
          default_tax_entity_type: string | null
          default_vat_registered_developer: boolean | null
          email: string | null
          entity_name: string
          id: string
          liquid_capital_reserve_zar: number | null
          logo_base64: string | null
          marginal_tax_rate_percent: number | null
          max_day1_cash_zar: number | null
          min_dev_poc_percent: number | null
          min_dev_yoc_percent: number | null
          min_dscr: number | null
          min_flip_roi_percent: number | null
          min_monthly_cashflow_zar: number | null
          min_net_roi_percent: number | null
          min_net_yield_percent: number | null
          municipal_directory: Json | null
          physical_address: string | null
          proposal_copy_overrides: Json | null
          registration_or_id: string | null
          remittance_instructions: string | null
          rental_forecast_view: string | null
          swift_code: string | null
          trading_as: string | null
          updated_at: string
          user_id: string
          vat_exempt_agent: boolean | null
          website: string | null
        }
        Insert: {
          account_holder?: string | null
          account_number?: string | null
          account_type?: string | null
          ai_settings?: Json | null
          analyzer_draft?: Json | null
          bank_name?: string | null
          baseline_hurdle_yield_percent?: number | null
          bio_summary?: string | null
          branch_code?: string | null
          contact_number?: string | null
          created_at?: string
          custom_node_benchmarks?: Json | null
          default_agent_commission_percent?: number | null
          default_hard_build_rate_per_sqm_zar?: number | null
          default_pre_sales_hurdle_percent?: number | null
          default_prime_rate_percent?: number | null
          default_tax_entity_type?: string | null
          default_vat_registered_developer?: boolean | null
          email?: string | null
          entity_name?: string
          id: string
          liquid_capital_reserve_zar?: number | null
          logo_base64?: string | null
          marginal_tax_rate_percent?: number | null
          max_day1_cash_zar?: number | null
          min_dev_poc_percent?: number | null
          min_dev_yoc_percent?: number | null
          min_dscr?: number | null
          min_flip_roi_percent?: number | null
          min_monthly_cashflow_zar?: number | null
          min_net_roi_percent?: number | null
          min_net_yield_percent?: number | null
          municipal_directory?: Json | null
          physical_address?: string | null
          proposal_copy_overrides?: Json | null
          registration_or_id?: string | null
          remittance_instructions?: string | null
          rental_forecast_view?: string | null
          swift_code?: string | null
          trading_as?: string | null
          updated_at?: string
          user_id?: string
          vat_exempt_agent?: boolean | null
          website?: string | null
        }
        Update: {
          account_holder?: string | null
          account_number?: string | null
          account_type?: string | null
          ai_settings?: Json | null
          analyzer_draft?: Json | null
          bank_name?: string | null
          baseline_hurdle_yield_percent?: number | null
          bio_summary?: string | null
          branch_code?: string | null
          contact_number?: string | null
          created_at?: string
          custom_node_benchmarks?: Json | null
          default_agent_commission_percent?: number | null
          default_hard_build_rate_per_sqm_zar?: number | null
          default_pre_sales_hurdle_percent?: number | null
          default_prime_rate_percent?: number | null
          default_tax_entity_type?: string | null
          default_vat_registered_developer?: boolean | null
          email?: string | null
          entity_name?: string
          id?: string
          liquid_capital_reserve_zar?: number | null
          logo_base64?: string | null
          marginal_tax_rate_percent?: number | null
          max_day1_cash_zar?: number | null
          min_dev_poc_percent?: number | null
          min_dev_yoc_percent?: number | null
          min_dscr?: number | null
          min_flip_roi_percent?: number | null
          min_monthly_cashflow_zar?: number | null
          min_net_roi_percent?: number | null
          min_net_yield_percent?: number | null
          municipal_directory?: Json | null
          physical_address?: string | null
          proposal_copy_overrides?: Json | null
          registration_or_id?: string | null
          remittance_instructions?: string | null
          rental_forecast_view?: string | null
          swift_code?: string | null
          trading_as?: string | null
          updated_at?: string
          user_id?: string
          vat_exempt_agent?: boolean | null
          website?: string | null
        }
        Relationships: []
      }
      properties: {
        Row: {
          actual_sale_price_zar: number | null
          address: string
          agency_commission_percent: number | null
          agency_contact: string | null
          agency_name: string | null
          agency_vat_applicable: boolean | null
          agm_date: string | null
          ancillary_incomes: Json
          annual_building_insurance_zar: number | null
          applicants: Json | null
          archived_leases: Json | null
          arrears_opening_balance_zar: number | null
          arrears_write_offs: Json | null
          bond_interest_rate_percent: number | null
          bond_payment_effective_date: string | null
          bond_revision_note: string | null
          capital_raised_zar: number | null
          city: string
          co_funders_notes: string | null
          coc_checklist: Json
          converted_from_flip_id: string | null
          created_at: string
          drive_vault: Json
          exit_notes: string | null
          extra_monthly_payment_zar: number | null
          floor_area_sqm: number | null
          funding_required_zar: number | null
          id: string
          investment_node_id: string | null
          is_brrrr_property: boolean | null
          leases: Json
          loan_term_years: number | null
          maintenance_history: Json
          management_type: string | null
          market_value_zar: number | null
          meter_readings: Json
          meter_registry: Json | null
          monthly_agent_fee_zar: number | null
          monthly_bond_payment_zar: number | null
          monthly_communal_services_zar: number | null
          monthly_gross_rent_zar: number | null
          monthly_levies_zar: number | null
          monthly_maintenance_reserve_zar: number | null
          monthly_prepaid_vending_fee_zar: number | null
          monthly_rates_taxes_zar: number | null
          net_cash_proceeds_zar: number | null
          notes: string | null
          number_of_units: number | null
          outstanding_bond_balance_zar: number | null
          payment_records: Json | null
          portfolio_group: string | null
          prepaid_vendor_name: string | null
          primary_funder_contact: string | null
          primary_funder_name: string | null
          primary_funder_type: string | null
          promised_payout_schedule: string | null
          promised_return_rate_percent: number | null
          promised_return_type: string | null
          property_type: string | null
          province: string | null
          purchase_date: string | null
          purchase_price_zar: number | null
          refinance_history: Json
          section_13sex_annual_shield_zar: number | null
          security_offered: string | null
          sold_date: string | null
          source: string | null
          status: string
          tax_entity_type_override: string | null
          title: string
          total_equity_extracted_zar: number | null
          transactions: Json | null
          unpaid_utility_arrears_zar: number | null
          updated_at: string
          user_id: string
          utility_statements: Json
          utility_type: string | null
        }
        Insert: {
          actual_sale_price_zar?: number | null
          address?: string
          agency_commission_percent?: number | null
          agency_contact?: string | null
          agency_name?: string | null
          agency_vat_applicable?: boolean | null
          agm_date?: string | null
          ancillary_incomes?: Json
          annual_building_insurance_zar?: number | null
          applicants?: Json | null
          archived_leases?: Json | null
          arrears_opening_balance_zar?: number | null
          arrears_write_offs?: Json | null
          bond_interest_rate_percent?: number | null
          bond_payment_effective_date?: string | null
          bond_revision_note?: string | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          coc_checklist?: Json
          converted_from_flip_id?: string | null
          created_at?: string
          drive_vault?: Json
          exit_notes?: string | null
          extra_monthly_payment_zar?: number | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          id?: string
          investment_node_id?: string | null
          is_brrrr_property?: boolean | null
          leases?: Json
          loan_term_years?: number | null
          maintenance_history?: Json
          management_type?: string | null
          market_value_zar?: number | null
          meter_readings?: Json
          meter_registry?: Json | null
          monthly_agent_fee_zar?: number | null
          monthly_bond_payment_zar?: number | null
          monthly_communal_services_zar?: number | null
          monthly_gross_rent_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_maintenance_reserve_zar?: number | null
          monthly_prepaid_vending_fee_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          net_cash_proceeds_zar?: number | null
          notes?: string | null
          number_of_units?: number | null
          outstanding_bond_balance_zar?: number | null
          payment_records?: Json | null
          portfolio_group?: string | null
          prepaid_vendor_name?: string | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_date?: string | null
          purchase_price_zar?: number | null
          refinance_history?: Json
          section_13sex_annual_shield_zar?: number | null
          security_offered?: string | null
          sold_date?: string | null
          source?: string | null
          status?: string
          tax_entity_type_override?: string | null
          title: string
          total_equity_extracted_zar?: number | null
          transactions?: Json | null
          unpaid_utility_arrears_zar?: number | null
          updated_at?: string
          user_id?: string
          utility_statements?: Json
          utility_type?: string | null
        }
        Update: {
          actual_sale_price_zar?: number | null
          address?: string
          agency_commission_percent?: number | null
          agency_contact?: string | null
          agency_name?: string | null
          agency_vat_applicable?: boolean | null
          agm_date?: string | null
          ancillary_incomes?: Json
          annual_building_insurance_zar?: number | null
          applicants?: Json | null
          archived_leases?: Json | null
          arrears_opening_balance_zar?: number | null
          arrears_write_offs?: Json | null
          bond_interest_rate_percent?: number | null
          bond_payment_effective_date?: string | null
          bond_revision_note?: string | null
          capital_raised_zar?: number | null
          city?: string
          co_funders_notes?: string | null
          coc_checklist?: Json
          converted_from_flip_id?: string | null
          created_at?: string
          drive_vault?: Json
          exit_notes?: string | null
          extra_monthly_payment_zar?: number | null
          floor_area_sqm?: number | null
          funding_required_zar?: number | null
          id?: string
          investment_node_id?: string | null
          is_brrrr_property?: boolean | null
          leases?: Json
          loan_term_years?: number | null
          maintenance_history?: Json
          management_type?: string | null
          market_value_zar?: number | null
          meter_readings?: Json
          meter_registry?: Json | null
          monthly_agent_fee_zar?: number | null
          monthly_bond_payment_zar?: number | null
          monthly_communal_services_zar?: number | null
          monthly_gross_rent_zar?: number | null
          monthly_levies_zar?: number | null
          monthly_maintenance_reserve_zar?: number | null
          monthly_prepaid_vending_fee_zar?: number | null
          monthly_rates_taxes_zar?: number | null
          net_cash_proceeds_zar?: number | null
          notes?: string | null
          number_of_units?: number | null
          outstanding_bond_balance_zar?: number | null
          payment_records?: Json | null
          portfolio_group?: string | null
          prepaid_vendor_name?: string | null
          primary_funder_contact?: string | null
          primary_funder_name?: string | null
          primary_funder_type?: string | null
          promised_payout_schedule?: string | null
          promised_return_rate_percent?: number | null
          promised_return_type?: string | null
          property_type?: string | null
          province?: string | null
          purchase_date?: string | null
          purchase_price_zar?: number | null
          refinance_history?: Json
          section_13sex_annual_shield_zar?: number | null
          security_offered?: string | null
          sold_date?: string | null
          source?: string | null
          status?: string
          tax_entity_type_override?: string | null
          title?: string
          total_equity_extracted_zar?: number | null
          transactions?: Json | null
          unpaid_utility_arrears_zar?: number | null
          updated_at?: string
          user_id?: string
          utility_statements?: Json
          utility_type?: string | null
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          account_number: string | null
          branch_location: string
          category: string
          contact_person: string | null
          created_at: string
          discount_terms: string | null
          email: string | null
          has_coc: boolean | null
          id: string
          name: string
          notes?: string | null
          phone: string
          rating: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_number?: string | null
          branch_location?: string
          category?: string
          contact_person?: string | null
          created_at?: string
          discount_terms?: string | null
          email?: string | null
          has_coc?: boolean | null
          id?: string
          name: string
          notes?: string | null
          phone?: string
          rating?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_number?: string | null
          branch_location?: string
          category?: string
          contact_person?: string | null
          created_at?: string
          discount_terms?: string | null
          email?: string | null
          has_coc?: boolean | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string
          rating?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          created_at: string
          description: string | null
          due_date: string
          id: string
          linked_entity: Json
          priority: string
          recurrence?: string | null
          recurrence_end_date?: string | null
          recurrence_group_id?: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          due_date?: string
          id?: string
          linked_entity?: Json
          priority?: string
          recurrence?: string | null
          recurrence_end_date?: string | null
          recurrence_group_id?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          due_date?: string
          id?: string
          linked_entity?: Json
          priority?: string
          recurrence?: string | null
          recurrence_end_date?: string | null
          recurrence_group_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_feedback: {
        Row: {
          category: string
          contact_optional: string | null
          created_at: string
          diagnostics: Json
          id: string
          message: string
          module_route: string
          user_id: string | null
        }
        Insert: {
          category: string
          contact_optional?: string | null
          created_at?: string
          diagnostics?: Json
          id?: string
          message: string
          module_route: string
          user_id?: string | null
        }
        Update: {
          category?: string
          contact_optional?: string | null
          created_at?: string
          diagnostics?: Json
          id?: string
          message?: string
          module_route?: string
          user_id?: string | null
        }
        Relationships: []
      }
      mandate_activity_and_notifications: {
        Row: {
          actor_user_id: string
          body: string | null
          category: string
          created_at: string
          id: string
          kind: string
          mandate_id: string
          owner_user_id: string
          payload: Json
          property_id: string
          status: string
          title: string
        }
        Insert: {
          actor_user_id: string
          body?: string | null
          category: string
          created_at?: string
          id?: string
          kind: string
          mandate_id: string
          owner_user_id: string
          payload?: Json
          property_id: string
          status?: string
          title: string
        }
        Update: {
          actor_user_id?: string
          body?: string | null
          category?: string
          created_at?: string
          id?: string
          kind?: string
          mandate_id?: string
          owner_user_id?: string
          payload?: Json
          property_id?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "mandate_activity_and_notifications_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "property_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      property_mandates: {
        Row: {
          access_level: string
          collection_model: string
          commission_basis: string
          commission_percent: number
          created_at: string
          expires_at: string
          fixed_monthly_fee_zar: number | null
          id: string
          invite_token: string | null
          manager_email: string
          manager_user_id: string | null
          owner_user_id: string
          property_id: string
          revoked_at: string | null
          starts_at: string
          status: string
          updated_at: string
          vat_applicable: boolean
        }
        Insert: {
          access_level: string
          collection_model?: string
          commission_basis?: string
          commission_percent?: number
          created_at?: string
          expires_at: string
          fixed_monthly_fee_zar?: number | null
          id?: string
          invite_token?: string | null
          manager_email: string
          manager_user_id?: string | null
          owner_user_id: string
          property_id: string
          revoked_at?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          vat_applicable?: boolean
        }
        Update: {
          access_level?: string
          collection_model?: string
          commission_basis?: string
          commission_percent?: number
          created_at?: string
          expires_at?: string
          fixed_monthly_fee_zar?: number | null
          id?: string
          invite_token?: string | null
          manager_email?: string
          manager_user_id?: string | null
          owner_user_id?: string
          property_id?: string
          revoked_at?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          vat_applicable?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "fk_property_mandates_property"
            columns: ["owner_user_id", "property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
    }
    Views: {
      investor_profiles: {
        Row: {
          account_holder: string | null
          account_number: string | null
          account_type: string | null
          ai_settings: Json | null
          analyzer_draft: Json | null
          bank_name: string | null
          baseline_hurdle_yield_percent: number | null
          bio_summary: string | null
          branch_code: string | null
          contact_number: string | null
          created_at: string | null
          custom_node_benchmarks: Json | null
          default_agent_commission_percent: number | null
          default_hard_build_rate_per_sqm_zar: number | null
          default_pre_sales_hurdle_percent: number | null
          default_prime_rate_percent: number | null
          default_tax_entity_type: string | null
          default_vat_registered_developer: boolean | null
          email: string | null
          entity_name: string | null
          id: string | null
          liquid_capital_reserve_zar: number | null
          logo_base64: string | null
          marginal_tax_rate_percent: number | null
          max_day1_cash_zar: number | null
          min_dev_poc_percent: number | null
          min_dev_yoc_percent: number | null
          min_dscr: number | null
          min_flip_roi_percent: number | null
          min_monthly_cashflow_zar: number | null
          min_net_roi_percent: number | null
          min_net_yield_percent: number | null
          physical_address: string | null
          proposal_copy_overrides: Json | null
          registration_or_id: string | null
          remittance_instructions: string | null
          rental_forecast_view: string | null
          swift_code: string | null
          trading_as: string | null
          updated_at: string | null
          user_id: string | null
          vat_exempt_agent: boolean | null
          website: string | null
        }
        Insert: {
          account_holder?: string | null
          account_number?: string | null
          account_type?: string | null
          ai_settings?: Json | null
          analyzer_draft?: Json | null
          bank_name?: string | null
          baseline_hurdle_yield_percent?: number | null
          bio_summary?: string | null
          branch_code?: string | null
          contact_number?: string | null
          created_at?: string | null
          custom_node_benchmarks?: Json | null
          default_agent_commission_percent?: number | null
          default_hard_build_rate_per_sqm_zar?: number | null
          default_pre_sales_hurdle_percent?: number | null
          default_prime_rate_percent?: number | null
          default_tax_entity_type?: string | null
          default_vat_registered_developer?: boolean | null
          email?: string | null
          entity_name?: string | null
          id?: string | null
          liquid_capital_reserve_zar?: number | null
          logo_base64?: string | null
          marginal_tax_rate_percent?: number | null
          max_day1_cash_zar?: number | null
          min_dev_poc_percent?: number | null
          min_dev_yoc_percent?: number | null
          min_dscr?: number | null
          min_flip_roi_percent?: number | null
          min_monthly_cashflow_zar?: number | null
          min_net_roi_percent?: number | null
          min_net_yield_percent?: number | null
          physical_address?: string | null
          proposal_copy_overrides?: Json | null
          registration_or_id?: string | null
          remittance_instructions?: string | null
          rental_forecast_view?: string | null
          swift_code?: string | null
          trading_as?: string | null
          updated_at?: string | null
          user_id?: string | null
          vat_exempt_agent?: boolean | null
          website?: string | null
        }
        Update: {
          account_holder?: string | null
          account_number?: string | null
          account_type?: string | null
          ai_settings?: Json | null
          analyzer_draft?: Json | null
          bank_name?: string | null
          baseline_hurdle_yield_percent?: number | null
          bio_summary?: string | null
          branch_code?: string | null
          contact_number?: string | null
          created_at?: string | null
          custom_node_benchmarks?: Json | null
          default_agent_commission_percent?: number | null
          default_hard_build_rate_per_sqm_zar?: number | null
          default_pre_sales_hurdle_percent?: number | null
          default_prime_rate_percent?: number | null
          default_tax_entity_type?: string | null
          default_vat_registered_developer?: boolean | null
          email?: string | null
          entity_name?: string | null
          id?: string | null
          liquid_capital_reserve_zar?: number | null
          logo_base64?: string | null
          marginal_tax_rate_percent?: number | null
          max_day1_cash_zar?: number | null
          min_dev_poc_percent?: number | null
          min_dev_yoc_percent?: number | null
          min_dscr?: number | null
          min_flip_roi_percent?: number | null
          min_monthly_cashflow_zar?: number | null
          min_net_roi_percent?: number | null
          min_net_yield_percent?: number | null
          physical_address?: string | null
          proposal_copy_overrides?: Json | null
          registration_or_id?: string | null
          remittance_instructions?: string | null
          rental_forecast_view?: string | null
          swift_code?: string | null
          trading_as?: string | null
          updated_at?: string | null
          user_id?: string | null
          vat_exempt_agent?: boolean | null
          website?: string | null
        }
        Relationships: []
      }
      schema_columns_inspection: {
        Row: {
          column_name: string | null
          data_type: string | null
          is_nullable: string | null
          table_name: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _resolve_accountant_query_email_target: {
        Args: { p_query_id: string }
        Returns: Json
      }
      accountant_clear_query: {
        Args: { p_query_id: string }
        Returns: Json
      }
      accountant_create_query: {
        Args: {
          p_body: string
          p_engagement_id: string
          p_entity_id: string | null
          p_entity_label: string | null
          p_entity_type: string
          p_tax_year: string | null
          p_title: string
        }
        Returns: Json
      }
      accountant_log_export_event: {
        Args: {
          p_engagement_id: string
          p_entity_filter?: string | null
          p_export_type: string
          p_tax_year?: string | null
        }
        Returns: Json
      }
      consume_rate_limit: {
        Args: {
          p_bucket_key: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          remaining: number
          retry_after_seconds: number
        }[]
      }
      get_accountant_client_portfolio: {
        Args: { p_engagement_id: string }
        Returns: Json
      }
      get_public_accountant_invite_preview: {
        Args: { p_token: string }
        Returns: Json
      }
      list_incoming_accountant_engagements: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      owner_log_accountant_engagement_audit: {
        Args: {
          p_body?: string | null
          p_engagement_id: string
          p_payload?: Json
          p_title: string
        }
        Returns: Json
      }
      owner_reply_accountant_query: {
        Args: { p_query_id: string; p_reply: string }
        Returns: Json
      }
      respond_to_accountant_engagement: {
        Args: {
          p_decision: string
          p_engagement_id: string
          p_invite_token?: string | null
        }
        Returns: Json
      }
      get_managed_properties: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_incoming_mandates_with_property: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_public_mandate_invite_preview: {
        Args: { p_token: string }
        Returns: Json
      }
      manager_add_maintenance_log: {
        Args: { p_property_id: string; p_log: Json; p_mandate_id?: string | null }
        Returns: Json
      }
      manager_add_meter_reading: {
        Args: { p_property_id: string; p_reading: Json; p_mandate_id?: string | null }
        Returns: Json
      }
      manager_record_tenant_payment: {
        Args: { p_property_id: string; p_payment: Json; p_mandate_id?: string | null }
        Returns: Json
      }
      manager_create_owner_escalation: {
        Args: {
          p_mandate_id: string
          p_property_id: string
          p_category: string
          p_title: string
          p_message: string
          p_estimated_cost_zar?: number | null
        }
        Returns: Json
      }
      manager_upsert_applicant: {
        Args: {
          p_property_id: string
          p_applicant: Json
          p_notify_owner?: boolean
          p_mandate_id?: string | null
        }
        Returns: Json
      }
      manager_create_commission_invoice: {
        Args: {
          p_property_id: string
          p_billing_month: string
          p_notes?: string | null
          p_mandate_id?: string | null
        }
        Returns: Json
      }
      owner_update_commission_invoice_status: {
        Args: {
          p_invoice_id: string
          p_new_status: string
          p_payment_reference?: string | null
        }
        Returns: Json
      }
      respond_to_property_mandate: {
        Args: {
          p_mandate_id: string
          p_decision: string
          p_invite_token?: string | null
        }
        Returns: Json
      }
      get_public_development_deal_room: {
        Args: { p_token: string }
        Returns: Json
      }
      get_public_tenant_statement: {
        Args: { p_lease_id: string }
        Returns: Json
      }
      get_upcoming_auction_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_schema_columns: {
        Args: { target_table?: string }
        Returns: {
          column_name: string
          data_type: string
          table_name: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
