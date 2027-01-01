export function customerTimelineNote({ status, note }) {
  if (status === 'paid' && (
    note === 'Payment confirmed' ||
    note === 'Payment HMAC verified' ||
    /^Payment verified via (stripe_sandbox|vietqr_dynamic) \(HMAC-SHA256 OK\)$/.test(note)
  )) {
    return '';
  }
  return note;
}
