-- ============================================================================
-- Migration: 20261218_public_mandate_invite_preview_rpc.sql
-- Purpose:   POPIA-minimized public preview RPC for /invite/[token] onboarding.
--            Allows an invited property manager (before sign-in/sign-up) to
--            inspect who invited them, the property title & city (NO street
--            address, NO tenant names, NO owner financials), mandate terms,
--            and a masked email hint (e.g. m***k@outlook.com).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_mandate_invite_preview(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_token text;
    v_row record;
    v_local text;
    v_domain text;
    v_masked_email text;
    v_effective_status text;
BEGIN
    IF p_token IS NULL THEN
        RETURN NULL;
    END IF;

    v_token := trim(p_token);
    IF length(v_token) < 16 THEN
        RETURN NULL;
    END IF;

    SELECT
        m.id AS mandate_id,
        m.status,
        m.manager_email,
        m.access_level,
        m.collection_model,
        m.commission_basis,
        m.commission_percent,
        m.fixed_monthly_fee_zar,
        m.vat_applicable,
        m.expires_at,
        p.title AS property_title,
        p.city AS property_city,
        owner_pr.entity_name AS owner_entity_name
    INTO v_row
    FROM public.property_mandates m
    JOIN public.properties p
        ON p.user_id = m.owner_user_id
       AND p.id = m.property_id
    LEFT JOIN public.profiles owner_pr
        ON owner_pr.user_id = m.owner_user_id
    WHERE m.invite_token = v_token
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Mask manager_email in SQL so raw email is never leaked before sign-in
    v_local := split_part(v_row.manager_email, '@', 1);
    v_domain := split_part(v_row.manager_email, '@', 2);

    IF length(v_local) > 2 THEN
        v_masked_email := left(v_local, 1) || '***' || right(v_local, 1) || '@' || v_domain;
    ELSIF length(v_local) > 0 THEN
        v_masked_email := left(v_local, 1) || '***@' || v_domain;
    ELSE
        v_masked_email := '***@' || v_domain;
    END IF;

    -- Compute effective status (treat past-due pending invites as expired)
    IF v_row.status = 'pending' AND v_row.expires_at < CURRENT_DATE THEN
        v_effective_status := 'expired';
    ELSE
        v_effective_status := v_row.status;
    END IF;

    RETURN jsonb_build_object(
        'mandateId', v_row.mandate_id,
        'status', v_effective_status,
        'ownerEntityName', coalesce(nullif(trim(v_row.owner_entity_name), ''), 'Property Owner'),
        'propertyTitle', coalesce(nullif(trim(v_row.property_title), ''), 'Rental Property'),
        'propertyCity', coalesce(nullif(trim(v_row.property_city), ''), 'South Africa'),
        'accessLevel', v_row.access_level,
        'collectionModel', v_row.collection_model,
        'commissionBasis', v_row.commission_basis,
        'commissionPercent', v_row.commission_percent,
        'fixedMonthlyFeeZAR', v_row.fixed_monthly_fee_zar,
        'vatApplicable', v_row.vat_applicable,
        'expiresAt', to_char(v_row.expires_at, 'YYYY-MM-DD'),
        'maskedManagerEmail', v_masked_email
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_mandate_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_mandate_invite_preview(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
