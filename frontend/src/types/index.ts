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
  functions?: StepFunction[];
  cycleTime?: number;
  waitTime?: number;
  changeover?: number;
  uptime?: number;
  operators?: number;
  firstPassYield?: number;
  batchSize?: number;
  WIP?: number;
  defectRate?: number;
  owner?: string;
}

export interface StepFunction {
  id: string;
  name: string;
  teams: string[];
  programs: string[];
}

export interface Connection {
  id: string;
  fromStepId: string;
  toStepId: string;
  type: 'material' | 'info';
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  inventoryUnits?: number;
  queueDays?: number;
  scheduleCadence?: string;
  futureFlowType?: 'fifo' | 'supermarket' | 'kanban' | '';
  label?: string;
}

export interface VsmMeta {
  productFamily: string;
  supplierName: string;
  customerName: string;
  demandPerDay: number;
  availableMinutesPerDay: number;
  taktTimeMinutes: number;
  buildPhase?: 'current' | 'future';
  currentStateLocked?: boolean;
  pacemakerStepId?: string;
}

export interface KaizenBurst {
  id: string;
  targetType: 'step' | 'connection' | 'map';
  targetId?: string;
  note: string;
}

export interface ValueStreamMap {
  steps: Step[];
  connections: Connection[];
  layout: {
    vsmMeta?: VsmMeta;
    kaizenBursts?: KaizenBurst[];
    [key: string]: any;
  };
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
