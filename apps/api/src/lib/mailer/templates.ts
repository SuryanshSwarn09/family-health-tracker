export function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildInviteEmail(opts: {
  inviteeName: string;
  familyName: string;
  role: string;
  inviteUrl: string;
  expiresHours: number;
}) {
  const roleLabel = opts.role === 'caregiver' ? 'Caregiver' : 'Viewer';
  const subject = `You're invited to ${opts.familyName} on Family Health Tracker`;
  const text = [
    `Hello ${opts.inviteeName},`,
    '',
    `You have been invited to join ${opts.familyName} as a ${roleLabel}.`,
    `Open the link below within ${opts.expiresHours} hours to create your password and access the app:`,
    opts.inviteUrl,
    '',
    'If you were not expecting this invitation, you can ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px;">
      <h2 style="color: #0f766e;">Family Health Tracker Invitation</h2>
      <p>Hello ${escapeHtml(opts.inviteeName)},</p>
      <p>You have been invited to join <strong>${escapeHtml(opts.familyName)}</strong> as a <strong>${escapeHtml(roleLabel)}</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(opts.inviteUrl)}" style="background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
          Accept invitation &amp; set password
        </a>
      </p>
      <p style="font-size:13px;color:#475569;">This link expires in ${opts.expiresHours} hours. If the button does not work, copy this link into your browser:<br />${escapeHtml(opts.inviteUrl)}</p>
      <p style="font-size:12px;color:#64748b;">If you were not expecting this invitation, you can safely ignore this email.</p>
    </div>
  `.trim();

  return { subject, text, html };
}

export function buildPasswordResetEmail(opts: { name: string; resetUrl: string; expiresMinutes: number }) {
  const subject = 'Reset your Family Health Tracker password';
  const text = [
    `Hello ${opts.name},`,
    '',
    `A password reset was requested for your account. Open the link below within ${opts.expiresMinutes} minutes to set a new password:`,
    opts.resetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px;">
      <h2 style="color: #0f766e;">Password Reset</h2>
      <p>Hello ${escapeHtml(opts.name)},</p>
      <p>We received a request to reset your password.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(opts.resetUrl)}" style="background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
          Reset password
        </a>
      </p>
      <p style="font-size:13px;color:#475569;">This link expires in ${opts.expiresMinutes} minutes. If the button does not work, paste this link into your browser:<br />${escapeHtml(opts.resetUrl)}</p>
      <p style="font-size:12px;color:#64748b;">If you did not request a reset, you can safely ignore this email.</p>
    </div>
  `.trim();

  return { subject, text, html };
}
