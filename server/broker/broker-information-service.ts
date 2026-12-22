import type { SupabaseClient } from '@supabase/supabase-js';

export interface BrokerInformation {
  brokerCompanyId: string | null;
  displayName: string;
  legalName: string | null;
  participantCode: string | null;
  registrationInfo: string | null;
  officialEmail: string | null;
  officialPhone: string | null;
  officialWebsite: string | null;
  officeAddress: string | null;
  logoUrl: string | null;
  source: 'supabase_authoritative' | 'unavailable_pending_config';
}

/**
 * Retrieves approved broker information strictly from `public.broker_companies`.
 * Never fabricates emails, phone numbers, participant codes, or addresses.
 */
export async function getBrokerInformation(params: {
  supabase: SupabaseClient | null;
  brokerCompanyId?: string | null;
}): Promise<{ status: 'ok' | 'schema_pending' | 'empty'; broker: BrokerInformation | null }> {
  if (!params.supabase) {
    return {
      status: 'schema_pending',
      broker: {
        brokerCompanyId: null,
        displayName: 'Senfin Securities Limited',
        legalName: null,
        participantCode: null,
        registrationInfo: null,
        officialEmail: null,
        officialPhone: null,
        officialWebsite: null,
        officeAddress: null,
        logoUrl: null,
        source: 'unavailable_pending_config',
      },
    };
  }

  let query = params.supabase
    .from('broker_companies')
    .select('id, name, code, active')
    .eq('active', true)
    .limit(1);

  if (params.brokerCompanyId) {
    query = query.eq('id', params.brokerCompanyId);
  }

  const { data, error } = await query;
  if (error) {
    return { status: 'schema_pending', broker: null };
  }
  const row = Array.isArray(data)
    ? (data[0] as { id: string; name: string; code?: string | null } | undefined)
    : undefined;
  if (!row) {
    return { status: 'empty', broker: null };
  }
  return {
    status: 'ok',
    broker: {
      brokerCompanyId: row.id,
      displayName: row.name,
      legalName: row.name,
      participantCode: row.code ?? null,
      registrationInfo: null,
      officialEmail: null,
      officialPhone: null,
      officialWebsite: null,
      officeAddress: null,
      logoUrl: null,
      source: 'supabase_authoritative',
    },
  };
}
