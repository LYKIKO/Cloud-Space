export interface Peer { id: string; name: string; address: string }
export interface Transfer {
  incoming: boolean;
  peer: Peer;
  file: string;
  size: number;
  bytes: number;
  status: 'waiting' | 'transferring' | 'complete' | 'declined' | 'failed' | 'cancelled';
}
export interface ShareState {
  enabled: boolean;
  name: string;
  id: string;
  error?: string;
  peers: Peer[];
  transfer?: Transfer;
}
export type ShareAction = 'status' | 'enable' | 'disable' | 'send' | 'accept' | 'decline' | 'cancel' | 'dismiss';
