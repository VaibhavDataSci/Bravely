import { redirect } from 'next/navigation';

// The old peer-room mock-up was replaced by private rooms in Peer practice.
export default function P2PRedirect() {
  redirect('/peer-practice');
}
