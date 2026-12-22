import type { SupabaseClient } from '@supabase/supabase-js';

export interface AdviserInformation {
  assigned: boolean;
  assignmentStatus: 'assigned' | 'pending_staff_assignment' | 'schema_pending';
  fullName: string | null;
  roleLabel: string | null;
  licenseReference: string | null;
  specialization: string | null;
  branchName: string | null;
  brokerCompanyName: string | null;
  professionalEmail: string | null;
  professionalPhone: string | null;
  availabilityNote: string | null;
  statusMessage: { en: string; si: string; ta: string };
}

/**
 * Retrieves applicant-authorized adviser details from `broker_application_assignments`,
 * `investment_advisers`, `broker_branches`, and `broker_companies`.
 * Never exposes private staff contacts or invents adviser assignments.
 */
export async function getAssignedAdviserInformation(params: {
  supabase: SupabaseClient | null;
  applicationId: string | null;
}): Promise<{ status: 'ok' | 'empty' | 'schema_pending'; adviser: AdviserInformation }> {
  const unassignedMessage = {
    en: 'No investment adviser has been assigned to your application yet. Your application remains in the Senfin review queue.',
    si: 'ඔබගේ අයදුම්පතට තවම ආයෝජන උපදේශකයෙකු පවරා නොමැත. එය Senfin සමාලෝචන පෝලිමේ පවතී.',
    ta: 'உங்கள் விண்ணப்பத்திற்கு இன்னும் முதலீட்டு ஆலோசகர் நியமிக்கப்படவில்லை. இது Senfin மதிப்பாய்வு வரிசையில் உள்ளது.',
  };

  if (!params.supabase || !params.applicationId) {
    return {
      status: params.supabase ? 'empty' : 'schema_pending',
      adviser: {
        assigned: false,
        assignmentStatus: params.supabase ? 'pending_staff_assignment' : 'schema_pending',
        fullName: null,
        roleLabel: null,
        licenseReference: null,
        specialization: null,
        branchName: null,
        brokerCompanyName: 'Senfin Securities Limited',
        professionalEmail: null,
        professionalPhone: null,
        availabilityNote: null,
        statusMessage: unassignedMessage,
      },
    };
  }

  const { data: assignment, error } = await params.supabase
    .from('broker_application_assignments')
    .select('broker_company_id, broker_branch_id, investment_adviser_id')
    .eq('application_id', params.applicationId)
    .limit(1)
    .maybeSingle();

  if (error) {
    return {
      status: 'schema_pending',
      adviser: {
        assigned: false,
        assignmentStatus: 'schema_pending',
        fullName: null,
        roleLabel: null,
        licenseReference: null,
        specialization: null,
        branchName: null,
        brokerCompanyName: null,
        professionalEmail: null,
        professionalPhone: null,
        availabilityNote: null,
        statusMessage: {
          en: 'Adviser assignment details are currently unavailable under database permissions.',
          si: 'දත්ත ගබඩා අවසර යටතේ උපදේශක විස්තර දැනට ලබා ගත නොහැක.',
          ta: 'தரவுத்தள அனுமதிகளின் கீழ் ஆலோசகர் விவரங்கள் தற்போது கிடைக்கவில்லை.',
        },
      },
    };
  }

  const row = assignment as {
    broker_company_id?: string | null;
    broker_branch_id?: string | null;
    investment_adviser_id?: string | null;
  } | null;

  if (!row?.investment_adviser_id) {
    return {
      status: 'empty',
      adviser: {
        assigned: false,
        assignmentStatus: 'pending_staff_assignment',
        fullName: null,
        roleLabel: null,
        licenseReference: null,
        specialization: null,
        branchName: null,
        brokerCompanyName: 'Senfin Securities Limited',
        professionalEmail: null,
        professionalPhone: null,
        availabilityNote: null,
        statusMessage: unassignedMessage,
      },
    };
  }

  const [{ data: adv }, { data: branch }, { data: comp }] = await Promise.all([
    params.supabase
      .from('investment_advisers')
      .select('full_name, license_reference')
      .eq('id', row.investment_adviser_id)
      .maybeSingle(),
    row.broker_branch_id
      ? params.supabase.from('broker_branches').select('name').eq('id', row.broker_branch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    row.broker_company_id
      ? params.supabase.from('broker_companies').select('name').eq('id', row.broker_company_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const advRow = adv as { full_name?: string; license_reference?: string | null } | null;
  if (!advRow?.full_name) {
    return {
      status: 'empty',
      adviser: {
        assigned: false,
        assignmentStatus: 'pending_staff_assignment',
        fullName: null,
        roleLabel: null,
        licenseReference: null,
        specialization: null,
        branchName: (branch as { name?: string } | null)?.name ?? null,
        brokerCompanyName: (comp as { name?: string } | null)?.name ?? 'Senfin Securities Limited',
        professionalEmail: null,
        professionalPhone: null,
        availabilityNote: null,
        statusMessage: unassignedMessage,
      },
    };
  }

  return {
    status: 'ok',
    adviser: {
      assigned: true,
      assignmentStatus: 'assigned',
      fullName: advRow.full_name,
      roleLabel: 'Investment Adviser',
      licenseReference: advRow.license_reference ?? null,
      specialization: null,
      branchName: (branch as { name?: string } | null)?.name ?? null,
      brokerCompanyName: (comp as { name?: string } | null)?.name ?? 'Senfin Securities Limited',
      professionalEmail: null,
      professionalPhone: null,
      availabilityNote: null,
      statusMessage: {
        en: 'An investment adviser is assigned to assist with your application.',
        si: 'ඔබගේ අයදුම්පතට සහාය වීමට ආයෝජන උපදේශකයෙකු පවරා ඇත.',
        ta: 'உங்கள் விண்ணப்பத்திற்கு உதவ முதலீட்டு ஆலோசகர் நியமிக்கப்பட்டுள்ளார்.',
      },
    },
  };
}
