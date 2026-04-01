export interface User {
  id: number;
  email: string;
  name: string;
  role: string;
}

export interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

export interface Step {
  id: string;
  name: string;
  type: 'process' | 'delay' | 'information' | 'decision' | 'external';
  x: number;
  y: number;
  cycleTime?: number;
  waitTime?: number;
  changeover?: number;
  WIP?: number;
  defectRate?: number;
  owner?: string;
}

export interface Connection {
  id: string;
  fromStepId: string;
  toStepId: string;
  type: 'material' | 'info';
  label?: string;
}

export interface ValueStreamMap {
  steps: Step[];
  connections: Connection[];
  layout: Record<string, any>;
}

export interface ValueStream {
  id: number;
  name: string;
  description: string | null;
  owner_user_id: number;
  department: string | null;
  is_current_state: boolean;
  map_json: ValueStreamMap;
  created_at: Date;
  updated_at: Date;
}
