import { redirect } from 'next/navigation';

// The building is now chosen on the address step (/paring); old links land there.
export default function BuildingPage() {
  redirect('/paring');
}
