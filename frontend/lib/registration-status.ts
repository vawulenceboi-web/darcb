const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  profile_submitted: 'Profile Submitted',
  selfie_uploaded: 'Verification In Progress',
  liveness_verified: 'Identity Verified',
  payment_pending: 'Payment Pending',
  pending_admin_approval: 'Pending Admin Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  restricted: 'Restricted',
  deactivated: 'Deactivated',
};

const KYC_STATUS_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  session_created: 'Verification Started',
  pending: 'Verification In Progress',
  verified: 'Verified',
  failed: 'Verification Failed',
  review_required: 'Review Required',
};

function titleCaseFallback(value: string) {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatVerificationStatus(value: string | null | undefined) {
  if (!value) {
    return 'Unknown';
  }

  return VERIFICATION_STATUS_LABELS[value] || titleCaseFallback(value);
}

export function formatKycStatus(value: string | null | undefined) {
  if (!value) {
    return 'Not Started';
  }

  return KYC_STATUS_LABELS[value] || titleCaseFallback(value);
}
