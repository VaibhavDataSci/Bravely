import { redirect } from 'next/navigation';

// Interview setup now offers AI interviews directly; peer interviews live in Peer practice.
export default function MockRedirect() {
  redirect('/solo-select');
}
