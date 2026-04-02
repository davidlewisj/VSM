import { useParams, useNavigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { Stage, Layer, Rect, Text, Group, Circle, Arrow, Line } from 'react-konva';
import { useAuth } from '../hooks/useAuth';
import { valueStreamService } from '../services/api';
import type { ValueStream, Step, StepFunction, Connection, VsmMeta, KaizenBurst } from '../types/index';
import '../styles/canvas.css';

const STEP_COLORS: Record<Step['type'], { fill: string; stroke: string; text: string }> = {
  process: { fill: '#1f7a8c', stroke: '#14505d', text: '#ffffff' },
  delay: { fill: '#f0b429', stroke: '#a66b00', text: '#1e1e1e' },
  information: { fill: '#2f9e44', stroke: '#1f6f30', text: '#ffffff' },
  decision: { fill: '#ef6c57', stroke: '#b24532', text: '#ffffff' },
  external: { fill: '#586069', stroke: '#3f454b', text: '#ffffff' },
};

const STRICT_VSM_MODE = true;
const TOOL_TYPES: Step['type'][] = STRICT_VSM_MODE ? ['process'] : ['process', 'delay', 'information', 'decision', 'external'];
const STEP_W = 144;
const STEP_H = 84;
const TOOL_DRAG_MIME = 'application/x-vsm-step-type';
const ANCHOR_RADIUS = 6;
const SIDEBAR_MIN_WIDTH = 280;
const SIDEBAR_MAX_WIDTH = 420;
const SIDEBAR_DEFAULT_WIDTH = 316;
const PANEL_MIN_WIDTH = 240;
const PANEL_MAX_WIDTH = 420;
const PANEL_DEFAULT_WIDTH = 280;

type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
type AnchorRef = { stepId: string; side: AnchorSide };
type Box = { x: number; y: number; width: number; height: number };

const truncateText = (input: string, max: number): string =>
  input.length > max ? `${input.slice(0, max - 1)}...` : input;

const buildDefaultVsmMeta = (): VsmMeta => ({
  productFamily: '',
  supplierName: 'Supplier',
  customerName: 'Customer',
  demandPerDay: 0,
  availableMinutesPerDay: 0,
  taktTimeMinutes: 0,
  buildPhase: 'current',
  currentStateLocked: false,
  pacemakerStepId: undefined,
});

const computeTakt = (demandPerDay: number, availableMinutesPerDay: number): number => {
  if (!demandPerDay || !availableMinutesPerDay || demandPerDay <= 0 || availableMinutesPerDay <= 0) return 0;
  return Number((availableMinutesPerDay / demandPerDay).toFixed(2));
};

const getTrianglePoints = (x: number, y: number, size = 14): number[] => [
  x,
  y - size,
  x + size,
  y + size,
  x - size,
  y + size,
];

const getConnectionLaneKey = (connection: Connection): string => {
  const fromSide = connection.fromSide || 'right';
  const toSide = connection.toSide || 'left';
  return `${connection.fromStepId}:${fromSide}->${connection.toStepId}:${toSide}`;
};

const boxesOverlap = (a: Box, b: Box, padding = 0): boolean =>
  a.x < b.x + b.width + padding &&
  a.x + a.width + padding > b.x &&
  a.y < b.y + b.height + padding &&
  a.y + a.height + padding > b.y;

const parseTagList = (value: string): string[] =>
  value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

const normalizeStepFunctions = (raw: unknown): StepFunction[] => {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item, index) => {
      if (typeof item === 'string') {
        const name = item.trim();
        if (!name) return null;
        return {
          id: `fn-legacy-${index}-${Date.now()}`,
          name,
          teams: [],
          programs: [],
        } as StepFunction;
      }

      if (item && typeof item === 'object') {
        const candidate = item as Partial<StepFunction> & { name?: unknown; teams?: unknown; programs?: unknown };
        const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
        if (!name) return null;

        const teams = Array.isArray(candidate.teams)
          ? candidate.teams.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean)
          : [];
        const programs = Array.isArray(candidate.programs)
          ? candidate.programs.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean)
          : [];

        return {
          id: typeof candidate.id === 'string' && candidate.id ? candidate.id : `fn-${Date.now()}-${index}`,
          name,
          teams,
          programs,
        } as StepFunction;
      }

      return null;
    })
    .filter((fn): fn is StepFunction => Boolean(fn));
};

const STEP_TYPE_INFO: Record<Step['type'], { label: string; description: string; placement: string }> = {
  process: {
    label: 'Process',
    description: 'A value-adding activity where work is performed or transformed.',
    placement: 'Place along the main left-to-right flow in execution order.',
  },
  delay: {
    label: 'Delay',
    description: 'A waiting or queue step where work is paused before the next activity.',
    placement: 'Place between two process steps where handoff or waiting occurs.',
  },
  information: {
    label: 'Information',
    description: 'A data, communication, or instruction exchange that guides work.',
    placement: 'Place above or below the main flow near the step it informs.',
  },
  decision: {
    label: 'Decision',
    description: 'A branch point where the path changes based on a condition.',
    placement: 'Place before diverging paths or alternate processing routes.',
  },
  external: {
    label: 'External',
    description: 'A supplier, customer, or outside system interacting with the stream.',
    placement: 'Place at the edges of the map where external inputs or outputs connect.',
  },
};

export const CanvasPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canvasMainRef = useRef<HTMLDivElement | null>(null);
  const sidebarShellRef = useRef<HTMLDivElement | null>(null);
  const sidebarDragStartXRef = useRef<number | null>(null);
  const sidebarDragStartWidthRef = useRef<number>(SIDEBAR_DEFAULT_WIDTH);
  const panelShellRef = useRef<HTMLDivElement | null>(null);
  const panelDragStartXRef = useRef<number | null>(null);
  const panelDragStartWidthRef = useRef<number>(PANEL_DEFAULT_WIDTH);
  const autoSpacedStreamIdRef = useRef<number | null>(null);
  const stageRef = useRef<any>(null);
  const [stream, setStream] = useState<ValueStream | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 650 });
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH);
  const [isSidebarResizing, setIsSidebarResizing] = useState(false);
  const [panelWidth, setPanelWidth] = useState(PANEL_DEFAULT_WIDTH);
  const [isPanelResizing, setIsPanelResizing] = useState(false);
  const [selectedTool, setSelectedTool] = useState<Step['type']>('process');
  const [connectionMode, setConnectionMode] = useState<Connection['type']>('material');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<AnchorRef | null>(null);
  const [hoveredStepId, setHoveredStepId] = useState<string | null>(null);
  const [drawerStepId, setDrawerStepId] = useState<string | null>(null);
  const [drawerProgress, setDrawerProgress] = useState(0);
  const [previewPointer, setPreviewPointer] = useState<{ x: number; y: number } | null>(null);
  const [glowConnectionId, setGlowConnectionId] = useState<string | null>(null);
  const [glowIntensity, setGlowIntensity] = useState(0);
  const [newFunctionInput, setNewFunctionInput] = useState('');
  const [selectedFunctionIndex, setSelectedFunctionIndex] = useState(0);
  const [teamFilter, setTeamFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [newBurstNote, setNewBurstNote] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [isDropActive, setIsDropActive] = useState(false);

  useEffect(() => {
    if (!glowConnectionId) return;

    const durationMs = 620;
    const startedAt = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      const elapsed = now - startedAt;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      const intensity = Math.sin(eased * Math.PI);
      setGlowIntensity(intensity);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(animate);
      } else {
        setGlowIntensity(0);
        setGlowConnectionId(null);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [glowConnectionId]);

  useEffect(() => {
    if (hoveredStepId) {
      setDrawerStepId(hoveredStepId);
      setDrawerProgress(0);

      const durationMs = 180;
      const startedAt = performance.now();
      let rafId = 0;

      const animateIn = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDrawerProgress(eased);

        if (progress < 1) {
          rafId = window.requestAnimationFrame(animateIn);
        }
      };

      rafId = window.requestAnimationFrame(animateIn);
      return () => window.cancelAnimationFrame(rafId);
    }

    if (!drawerStepId) return;

    const durationMs = 140;
    const startedAt = performance.now();
    const start = drawerProgress;
    let rafId = 0;

    const animateOut = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const next = start * (1 - progress);
      setDrawerProgress(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(animateOut);
      } else {
        setDrawerStepId(null);
        setDrawerProgress(0);
      }
    };

    rafId = window.requestAnimationFrame(animateOut);
    return () => window.cancelAnimationFrame(rafId);
  }, [hoveredStepId]);

  const getAnchorPosition = (step: Step, side: AnchorSide) => {
    switch (side) {
      case 'top':
        return { x: step.x + STEP_W / 2, y: step.y };
      case 'right':
        return { x: step.x + STEP_W, y: step.y + STEP_H / 2 };
      case 'bottom':
        return { x: step.x + STEP_W / 2, y: step.y + STEP_H };
      case 'left':
        return { x: step.x, y: step.y + STEP_H / 2 };
      default:
        return { x: step.x + STEP_W / 2, y: step.y + STEP_H / 2 };
    }
  };

  const getStepById = (stepId: string) => stream?.map_json.steps.find((s) => s.id === stepId);

  const addConnectionBetweenAnchors = (from: AnchorRef, to: AnchorRef) => {
    if (!stream) return;
    if (currentStateLocked) {
      setError('Current-state connections are locked. Use Future State for future-flow annotations and kaizen planning.');
      return;
    }

    if (from.stepId === to.stepId) {
      setPendingAnchor(null);
      setPreviewPointer(null);
      setError('Choose a different step to create a connection.');
      return;
    }

    const exists = stream.map_json.connections.some(
      (connection) =>
        connection.fromStepId === from.stepId &&
        connection.toStepId === to.stepId &&
        connection.fromSide === from.side &&
        connection.toSide === to.side
    );

    if (exists) {
      setPendingAnchor(null);
      setPreviewPointer(null);
      setError('That connection already exists.');
      return;
    }

    const newConnection = {
      id: `conn-${Date.now()}`,
      fromStepId: from.stepId,
      toStepId: to.stepId,
      type: connectionMode,
      fromSide: from.side,
      toSide: to.side,
      inventoryUnits: 0,
      queueDays: 0,
      scheduleCadence: '',
    };

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        connections: [...stream.map_json.connections, newConnection],
      },
    });

    setGlowConnectionId(newConnection.id);
    setSelectedConnectionId(newConnection.id);
    setSelectedStepId(null);
    setPendingAnchor(null);
    setPreviewPointer(null);
    setError('');
    setNotice('Connection created. Save to persist changes.');
  };

  const handleAnchorClick = (stepId: string, side: AnchorSide) => {
    if (currentStateLocked) {
      setPendingAnchor(null);
      setPreviewPointer(null);
      setError('Current-state connections are locked. Use Future State for future-flow annotations and kaizen planning.');
      return;
    }

    const anchor: AnchorRef = { stepId, side };

    const sourceStep = getStepById(stepId);
    if (!sourceStep) return;

    if (!pendingAnchor) {
      setPendingAnchor(anchor);
      setPreviewPointer(getAnchorPosition(sourceStep, side));
      setError('');
      setNotice('Drag to preview a link, then click an anchor on another step to connect.');
      return;
    }

    addConnectionBetweenAnchors(pendingAnchor, anchor);
  };

  useEffect(() => {
    if (id) {
      loadStream();
    }
  }, [id]);

  useEffect(() => {
    if (!stream || loading) return;
    if (autoSpacedStreamIdRef.current === stream.id) return;

    const processOnly = (stream.map_json.steps || [])
      .filter((step) => step.type === 'process')
      .sort((a, b) => a.x - b.x);

    if (processOnly.length < 3) {
      autoSpacedStreamIdRef.current = stream.id;
      return;
    }

    let minGap = Number.POSITIVE_INFINITY;
    for (let i = 1; i < processOnly.length; i += 1) {
      minGap = Math.min(minGap, processOnly[i].x - processOnly[i - 1].x);
    }

    // Only auto-space maps that are visually cramped.
    if (minGap >= STEP_W + 36) {
      autoSpacedStreamIdRef.current = stream.id;
      return;
    }

    const centerStart = 184;
    const centerEnd = Math.max(centerStart + 80, canvasSize.width - 184);
    const centerStep = (centerEnd - centerStart) / (processOnly.length - 1);

    const xById = new Map<string, number>();
    processOnly.forEach((step, index) => {
      const centeredX = centerStart + centerStep * index - STEP_W / 2;
      const clampedX = Math.max(12, Math.min(canvasSize.width - STEP_W - 12, centeredX));
      xById.set(step.id, clampedX);
    });

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        steps: stream.map_json.steps.map((step) =>
          xById.has(step.id) ? { ...step, x: xById.get(step.id)! } : step
        ),
      },
    });

    autoSpacedStreamIdRef.current = stream.id;
    setNotice('Process steps auto-spaced for readability. Save to keep this layout.');
  }, [stream, loading, canvasSize.width]);

  useEffect(() => {
    if (!canvasMainRef.current) return;

    const observedElement = canvasMainRef.current;

    const updateCanvasSize = () => {
      const rect = observedElement.getBoundingClientRect();
      setCanvasSize({
        width: Math.max(760, Math.floor(rect.width - 24)),
        height: Math.max(500, Math.floor(rect.height - 24)),
      });
    };

    updateCanvasSize();
    const resizeObserver = new ResizeObserver(() => updateCanvasSize());
    resizeObserver.observe(observedElement);
    window.addEventListener('resize', updateCanvasSize);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateCanvasSize);
    };
  }, [loading]);

  useEffect(() => {
    if (!isSidebarResizing) return;

    const handlePointerMove = (event: PointerEvent) => {
      if (sidebarDragStartXRef.current === null) return;
      const deltaX = event.clientX - sidebarDragStartXRef.current;
      const nextWidth = Math.max(
        SIDEBAR_MIN_WIDTH,
        Math.min(SIDEBAR_MAX_WIDTH, sidebarDragStartWidthRef.current + deltaX)
      );
      setSidebarWidth(nextWidth);
    };

    const stopResizing = () => {
      setIsSidebarResizing(false);
      sidebarDragStartXRef.current = null;
    };

    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResizing);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResizing);
    };
  }, [isSidebarResizing]);

  useEffect(() => {
    if (!isPanelResizing) return;

    const handlePointerMove = (event: PointerEvent) => {
      if (panelDragStartXRef.current === null) return;
      const deltaX = panelDragStartXRef.current - event.clientX;
      const nextWidth = Math.max(
        PANEL_MIN_WIDTH,
        Math.min(PANEL_MAX_WIDTH, panelDragStartWidthRef.current + deltaX)
      );
      setPanelWidth(nextWidth);
    };

    const stopResizing = () => {
      setIsPanelResizing(false);
      panelDragStartXRef.current = null;
    };

    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResizing);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResizing);
    };
  }, [isPanelResizing]);

  const loadStream = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await valueStreamService.getById(parseInt(id!));
      data.map_json = data.map_json || { steps: [], connections: [], layout: {} };
      data.map_json.steps = (data.map_json.steps || []).map((step, index) => ({
        ...step,
        id: step.id || `step-loaded-${index}`,
        functions: normalizeStepFunctions((step as any).functions),
      }));
      data.map_json.connections = (data.map_json.connections || []).map((connection) => ({
        ...connection,
        type: connection.type || 'material',
        inventoryUnits: connection.inventoryUnits ?? 0,
        queueDays: connection.queueDays ?? 0,
        scheduleCadence: connection.scheduleCadence || '',
      }));
      data.map_json.layout = {
        ...(data.map_json.layout || {}),
        vsmMeta: {
          ...buildDefaultVsmMeta(),
          ...(data.map_json.layout?.vsmMeta || {}),
        },
        kaizenBursts: data.map_json.layout?.kaizenBursts || [],
      };
      setStream(data);
    } catch (err) {
      console.error('Failed to load stream:', err);
      setError('Could not load this stream. Returning to dashboard.');
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!stream) return;

    if (!checklistPass) {
      if (!checklist.boundaries || !checklist.productFamily || !checklist.taktInputs) {
        setError('Complete supplier/customer boundaries, product family, and takt inputs before saving.');
        return;
      }

      const missingMetrics = processSteps.find(
        (step) =>
          (step.cycleTime || 0) <= 0 ||
          (step.uptime || 0) <= 0 ||
          (step.operators || 0) <= 0 ||
          (step.firstPassYield || 0) <= 0 ||
          (step.batchSize || 0) <= 0
      );
      if (missingMetrics) {
        setSelectedStepId(missingMetrics.id);
        setSelectedConnectionId(null);
        setError('All process data-box metrics must be completed before saving.');
        return;
      }

      const missingFunctions = processSteps.find((step) => (step.functions || []).length === 0);
      if (missingFunctions) {
        setSelectedStepId(missingFunctions.id);
        setSelectedConnectionId(null);
        setError('Each process step needs at least one function before saving.');
        return;
      }

      if (!checklist.pacemaker) {
        setError('Select a pacemaker process before saving.');
        return;
      }

      if (!checklist.inventoryData || !checklist.infoFlowData) {
        setError('Complete material inventory and information cadence data on connections before saving.');
        return;
      }
    }

    try {
      setSaving(true);
      setError('');
      await valueStreamService.update(stream.id, {
        map_json: stream.map_json,
      });
      setNotice('Stream saved successfully.');
    } catch (err) {
      console.error('Failed to save stream:', err);
      setError('Failed to save stream. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const selectedStep = stream?.map_json.steps.find((step) => step.id === selectedStepId) || null;
  const selectedConnection = stream?.map_json.connections.find((connection) => connection.id === selectedConnectionId) || null;
  const selectedFunction = selectedStep?.functions?.[selectedFunctionIndex] || null;
  const vsmMeta: VsmMeta = stream?.map_json.layout?.vsmMeta || buildDefaultVsmMeta();
  const kaizenBursts: KaizenBurst[] = stream?.map_json.layout?.kaizenBursts || [];
  const buildPhase = vsmMeta.buildPhase || 'current';
  const currentStateLocked = Boolean(vsmMeta.currentStateLocked);
  const currentStateLockedMessage =
    'Current-state data is locked after entering future-state mode. Use future-flow strategy and kaizen bursts to plan the target state.';

  const blockLockedCurrentStateEdit = () => {
    setError(currentStateLockedMessage);
  };

  const updateCurrentStateVsmMeta = (changes: Partial<VsmMeta>) => {
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    setError('');
    updateVsmMeta(changes);
  };

  const updateCurrentStateStep = (changes: Partial<Step>) => {
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    setError('');
    updateSelectedStep(changes);
  };

  const updateCurrentStateConnection = (changes: Partial<Connection>) => {
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    setError('');
    updateSelectedConnection(changes);
  };

  const updateVsmMeta = (changes: Partial<VsmMeta>) => {
    if (!stream) return;

    const nextMeta = { ...vsmMeta, ...changes };
    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        layout: {
          ...stream.map_json.layout,
          vsmMeta: nextMeta,
        },
      },
    });
  };

  const updateKaizenBursts = (nextBursts: KaizenBurst[]) => {
    if (!stream) return;
    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        layout: {
          ...stream.map_json.layout,
          kaizenBursts: nextBursts,
        },
      },
    });
  };

  const addKaizenBurst = (targetType: KaizenBurst['targetType'], targetId: string | undefined, note: string) => {
    const trimmed = note.trim();
    if (!trimmed) return;

    const burst: KaizenBurst = {
      id: `kb-${Date.now()}`,
      targetType,
      targetId,
      note: trimmed,
    };
    updateKaizenBursts([...kaizenBursts, burst]);
    setNewBurstNote('');
    setNotice('Kaizen burst added.');
  };

  const removeKaizenBurst = (burstId: string) => {
    updateKaizenBursts(kaizenBursts.filter((burst) => burst.id !== burstId));
  };

  const processSteps = (stream?.map_json.steps || []).filter((step) => step.type === 'process');
  const totalQueueDays = (stream?.map_json.connections || []).reduce(
    (sum, connection) => sum + (connection.queueDays || 0),
    0
  );
  const totalCycleMinutes = processSteps.reduce((sum, step) => sum + (step.cycleTime || 0), 0);

  const checklist = {
    boundaries: Boolean(vsmMeta.supplierName.trim()) && Boolean(vsmMeta.customerName.trim()),
    productFamily: Boolean(vsmMeta.productFamily.trim()),
    taktInputs: (vsmMeta.demandPerDay || 0) > 0 && (vsmMeta.availableMinutesPerDay || 0) > 0,
    processCount: processSteps.length > 0,
    processMetrics: processSteps.every(
      (step) =>
        (step.cycleTime || 0) > 0 &&
        (step.changeover || 0) >= 0 &&
        (step.uptime || 0) > 0 &&
        (step.operators || 0) > 0 &&
        (step.firstPassYield || 0) > 0 &&
        (step.batchSize || 0) > 0
    ),
    processFunctions: processSteps.every((step) => (step.functions || []).length > 0),
    inventoryData: (stream?.map_json.connections || [])
      .filter((connection) => connection.type === 'material')
      .every((connection) => (connection.inventoryUnits || 0) >= 0 && (connection.queueDays || 0) >= 0),
    infoFlowData: (stream?.map_json.connections || [])
      .filter((connection) => connection.type === 'info')
      .every((connection) => Boolean((connection.scheduleCadence || '').trim())),
    pacemaker: Boolean(vsmMeta.pacemakerStepId),
  };

  const checklistPass = Object.values(checklist).every(Boolean);
  const canEnterFuturePhase = checklistPass;

  const generateKaizenBurstsFromGaps = () => {
    if (!stream) return;

    const nextBursts: KaizenBurst[] = [];
    const existingKey = new Set(kaizenBursts.map((burst) => `${burst.targetType}:${burst.targetId || ''}:${burst.note}`));

    const metricsGaps = processSteps.filter(
      (step) =>
        (step.cycleTime || 0) <= 0 ||
        (step.uptime || 0) <= 0 ||
        (step.operators || 0) <= 0 ||
        (step.firstPassYield || 0) <= 0 ||
        (step.batchSize || 0) <= 0
    );

    metricsGaps.forEach((step) => {
      const note = 'Complete process data-box metrics.';
      const key = `step:${step.id}:${note}`;
      if (!existingKey.has(key)) {
        nextBursts.push({ id: `kb-${Date.now()}-${nextBursts.length}`, targetType: 'step', targetId: step.id, note });
      }
    });

    if (!checklist.infoFlowData) {
      const note = 'Define schedule cadence for information flow.';
      const key = `map::${note}`;
      if (!existingKey.has(key)) {
        nextBursts.push({ id: `kb-${Date.now()}-${nextBursts.length}`, targetType: 'map', note });
      }
    }

    if (!checklist.inventoryData) {
      const note = 'Fill inventory units and queue days on material flow.';
      const key = `map::${note}`;
      if (!existingKey.has(key)) {
        nextBursts.push({ id: `kb-${Date.now()}-${nextBursts.length}`, targetType: 'map', note });
      }
    }

    if (nextBursts.length === 0) {
      setNotice('No new gaps detected for kaizen bursts.');
      return;
    }

    updateKaizenBursts([...kaizenBursts, ...nextBursts]);
    setNotice(`Added ${nextBursts.length} kaizen burst${nextBursts.length === 1 ? '' : 's'} from current gaps.`);
  };

  const orderedProcesses = [...processSteps].sort((a, b) => a.x - b.x);
  const firstProcess = orderedProcesses[0] || null;
  const lastProcess = orderedProcesses[orderedProcesses.length - 1] || null;
  // Keep framing cards anchored to the canvas, not to process-step movement.
  const boundaryCenterY = Math.max(60, Math.min(canvasSize.height - 120, Math.round(canvasSize.height * 0.22)));
  const boundaryBoxY = boundaryCenterY - 21;
  const supplierBoxX = 20;
  const customerBoxX = canvasSize.width - 140;
  const forbiddenPlacementRects: Box[] = [
    { x: supplierBoxX, y: boundaryBoxY, width: 120, height: 42 },
    { x: customerBoxX, y: boundaryBoxY, width: 120, height: 42 },
    { x: 18, y: canvasSize.height - 84, width: canvasSize.width - 36, height: 66 },
  ];

  const resolveStepPlacement = (nextX: number, nextY: number, movingStepId?: string) => {
    if (!stream) return { x: nextX, y: nextY };

    const clamp = (x: number, y: number) => ({
      x: Math.max(8, Math.min(canvasSize.width - STEP_W - 8, x)),
      y: Math.max(8, Math.min(canvasSize.height - STEP_H - 8, y)),
    });

    const otherStepBoxes: Box[] = stream.map_json.steps
      .filter((step) => step.id !== movingStepId)
      .map((step) => ({ x: step.x, y: step.y, width: STEP_W, height: STEP_H }));

    const isValid = (x: number, y: number) => {
      const candidate: Box = { x, y, width: STEP_W, height: STEP_H };
      const overlapsStep = otherStepBoxes.some((box) => boxesOverlap(candidate, box, 10));
      if (overlapsStep) return false;
      const overlapsFrame = forbiddenPlacementRects.some((box) => boxesOverlap(candidate, box, 8));
      return !overlapsFrame;
    };

    const start = clamp(nextX, nextY);
    if (isValid(start.x, start.y)) return start;

    const searchStep = 16;
    const maxRadius = 32;

    for (let radius = 1; radius <= maxRadius; radius += 1) {
      for (let ox = -radius; ox <= radius; ox += 1) {
        for (let oy = -radius; oy <= radius; oy += 1) {
          if (Math.abs(ox) !== radius && Math.abs(oy) !== radius) continue;
          const probe = clamp(start.x + ox * searchStep, start.y + oy * searchStep);
          if (isValid(probe.x, probe.y)) {
            return probe;
          }
        }
      }
    }

    return start;
  };

  const totalQueueForTimeline = orderedProcesses.reduce((sum, processStep) => {
    const incoming = (stream?.map_json.connections || []).filter(
      (connection) => connection.type === 'material' && connection.toStepId === processStep.id
    );
    return sum + incoming.reduce((acc, connection) => acc + (connection.queueDays || 0), 0);
  }, 0);
  const totalTimelineUnits = totalCycleMinutes + totalQueueForTimeline;

  const allTeams = Array.from(
    new Set(
      (stream?.map_json.steps || [])
        .flatMap((step) => step.functions || [])
        .flatMap((fn) => fn.teams || [])
    )
  ).sort((a, b) => a.localeCompare(b));

  const allPrograms = Array.from(
    new Set(
      (stream?.map_json.steps || [])
        .flatMap((step) => step.functions || [])
        .flatMap((fn) => fn.programs || [])
    )
  ).sort((a, b) => a.localeCompare(b));

  const stepMatchesFilter = (step: Step): boolean => {
    if (!teamFilter && !programFilter) return true;
    const functions = step.functions || [];

    return functions.some((fn) => {
      const matchesTeam = !teamFilter || fn.teams.includes(teamFilter);
      const matchesProgram = !programFilter || fn.programs.includes(programFilter);
      return matchesTeam && matchesProgram;
    });
  };

  useEffect(() => {
    setNewFunctionInput('');
    setSelectedFunctionIndex(0);
  }, [selectedStepId]);

  const updateSelectedStep = (changes: Partial<Step>) => {
    if (!stream || !selectedStepId) return;

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        steps: stream.map_json.steps.map((step) =>
          step.id === selectedStepId ? { ...step, ...changes } : step
        ),
      },
    });
  };

  const deleteSelectedStep = () => {
    if (!stream || !selectedStepId) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        steps: stream.map_json.steps.filter((step) => step.id !== selectedStepId),
        connections: stream.map_json.connections.filter(
          (connection) => connection.fromStepId !== selectedStepId && connection.toStepId !== selectedStepId
        ),
      },
    });
    setSelectedStepId(null);
    setSelectedConnectionId(null);
    setNotice('Step removed. Save to persist changes.');
  };

  const deleteSelectedConnection = () => {
    if (!stream || !selectedConnectionId) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        connections: stream.map_json.connections.filter((connection) => connection.id !== selectedConnectionId),
      },
    });
    setSelectedConnectionId(null);
    setNotice('Connection removed. Save to persist changes.');
  };

  const updateSelectedConnection = (changes: Partial<Connection>) => {
    if (!stream || !selectedConnectionId) return;

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        connections: stream.map_json.connections.map((connection) =>
          connection.id === selectedConnectionId ? { ...connection, ...changes } : connection
        ),
      },
    });
  };

  const addFunctionToSelectedStep = () => {
    if (!selectedStep) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    const value = newFunctionInput.trim();
    if (!value) return;

    const existing = selectedStep.functions || [];
    if (existing.some((fn) => fn.name.toLowerCase() === value.toLowerCase())) {
      setError('That function already exists for this step.');
      return;
    }

    const nextFn: StepFunction = {
      id: `fn-${Date.now()}`,
      name: value,
      teams: [],
      programs: [],
    };

    updateSelectedStep({ functions: [...existing, nextFn] });
    setSelectedFunctionIndex(existing.length);
    setNewFunctionInput('');
    setError('');
  };

  const removeFunctionFromSelectedStep = (functionIndex: number) => {
    if (!selectedStep) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    const nextFunctions = (selectedStep.functions || []).filter((_, index) => index !== functionIndex);
    updateSelectedStep({ functions: nextFunctions });
    setSelectedFunctionIndex((current) => Math.max(0, Math.min(current, nextFunctions.length - 1)));
  };

  const updateSelectedFunctionDetails = (updates: Partial<StepFunction>) => {
    if (!selectedStep) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    const nextFunctions = (selectedStep.functions || []).map((fn, index) =>
      index === selectedFunctionIndex ? { ...fn, ...updates } : fn
    );

    updateSelectedStep({ functions: nextFunctions });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!selectedConnectionId && !selectedStepId) return;

      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toLowerCase();
      const isTypingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(active?.isContentEditable);

      if (isTypingField) return;

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (selectedConnectionId) {
          deleteSelectedConnection();
          return;
        }

        if (selectedStepId) {
          deleteSelectedStep();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedConnectionId, selectedStepId, deleteSelectedConnection, deleteSelectedStep]);

  const addStep = (x: number, y: number, typeOverride?: Step['type']) => {
    if (!stream) return;
    if (currentStateLocked) {
      blockLockedCurrentStateEdit();
      return;
    }

    const stepType = typeOverride || selectedTool;
    const nextIndex = stream.map_json.steps.length + 1;
    const placed = resolveStepPlacement(x - STEP_W / 2, y - STEP_H / 2);
    const newStep: Step = {
      id: `step-${Date.now()}`,
      name: `${stepType[0].toUpperCase()}${stepType.slice(1)} ${nextIndex}`,
      type: stepType,
      functions: [],
      x: placed.x,
      y: placed.y,
    };

    setStream({
      ...stream,
      map_json: {
        ...stream.map_json,
        steps: [...stream.map_json.steps, newStep],
      },
    });
    setSelectedStepId(newStep.id);
    setSelectedConnectionId(null);
    setNotice(`${newStep.name} added. Save to persist changes.`);
  };

  const addStepFromDrop = (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDropActive(false);

    const droppedType = event.dataTransfer.getData(TOOL_DRAG_MIME) as Step['type'];
    if (!droppedType || !TOOL_TYPES.includes(droppedType)) return;

    const stageContainer = stageRef.current?.container?.();
    if (!stageContainer) return;

    const rect = stageContainer.getBoundingClientRect();
    const dropX = event.clientX - rect.left;
    const dropY = event.clientY - rect.top;

    if (dropX < 0 || dropY < 0 || dropX > canvasSize.width || dropY > canvasSize.height) {
      setError('Drop inside the canvas area to create a step.');
      return;
    }

    setSelectedTool(droppedType);
    setError('');
    addStep(dropX, dropY, droppedType);
  };

  if (loading) {
    return <div className="canvas-container"><p>Loading...</p></div>;
  }

  if (!stream) {
    return <div className="canvas-container"><p>Stream not found</p></div>;
  }

  return (
    <div className="canvas-page">
      <div className="canvas-header">
        <div className="header-left">
          <button onClick={() => navigate('/dashboard')} className="btn-secondary">
            ← Back
          </button>
          <h2>{stream.name}</h2>
          <span className="canvas-meta">Editor: {user?.name}</span>
        </div>
        <div className="header-right">
          <button onClick={handleSave} className="btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      <div className="canvas-content">
        <div
          ref={sidebarShellRef}
          className={`canvas-sidebar-shell ${isSidebarResizing ? 'is-resizing' : ''}`}
          style={{ width: `${sidebarWidth}px` }}
        >
          <aside className="canvas-sidebar">
            <h3>Tools</h3>
            <div className="tool-group">
              <h4>Step Types</h4>
              {TOOL_TYPES.map((tool) => (
                <button
                  key={tool}
                  className={`tool-button ${selectedTool === tool ? 'is-active' : ''}`}
                  onClick={() => setSelectedTool(tool)}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(TOOL_DRAG_MIME, tool);
                    event.dataTransfer.effectAllowed = 'copy';
                    setIsDropActive(true);
                  }}
                  onDragEnd={() => setIsDropActive(false)}
                >
                  {tool[0].toUpperCase() + tool.slice(1)}
                </button>
              ))}
            </div>
            <p className="text-sm">Drag a step type into the canvas to create it where you drop.</p>

            <div className="tool-help-card">
              <h5>VSM Build Rules</h5>
              <p>Strict mode is on. Build process blocks first, then material/info flows, then complete data boxes.</p>
              {currentStateLocked && (
                <p className="text-sm lock-note">Current-state fields are frozen. Use Future State to set target-flow strategy and kaizen bursts.</p>
              )}
              <div className="phase-toggle-row">
                <button
                  type="button"
                  className={`phase-toggle ${buildPhase === 'current' ? 'is-active' : ''}`}
                  onClick={() => updateVsmMeta({ buildPhase: 'current' })}
                >
                  Current State
                </button>
                <button
                  type="button"
                  className={`phase-toggle ${buildPhase === 'future' ? 'is-active' : ''}`}
                  onClick={() => {
                    if (!canEnterFuturePhase) {
                      setError('Complete all current-state checklist items before entering future-state mode.');
                      return;
                    }
                    setError('');
                    setPendingAnchor(null);
                    setPreviewPointer(null);
                    setNotice(
                      currentStateLocked
                        ? 'Future-state mode active.'
                        : 'Current state locked. Use future-flow strategy and kaizen bursts to design the target state.'
                    );
                    updateVsmMeta({ buildPhase: 'future', currentStateLocked: true });
                  }}
                >
                  Future State
                </button>
              </div>
              <div className="form-group">
                <label htmlFor="connection-mode">Connection Type</label>
                <select
                  id="connection-mode"
                  value={connectionMode}
                  disabled={currentStateLocked}
                  onChange={(event) => setConnectionMode(event.target.value as Connection['type'])}
                >
                  <option value="material">Material Flow</option>
                  <option value="info">Information Flow</option>
                </select>
              </div>
            </div>

            <div className="tool-help-card">
              <h5>Map Framing</h5>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="vsm-supplier">Supplier</label>
                  <input
                    id="vsm-supplier"
                    value={vsmMeta.supplierName}
                    disabled={currentStateLocked}
                    onChange={(event) => updateCurrentStateVsmMeta({ supplierName: event.target.value })}
                    placeholder="Supplier"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="vsm-customer">Customer</label>
                  <input
                    id="vsm-customer"
                    value={vsmMeta.customerName}
                    disabled={currentStateLocked}
                    onChange={(event) => updateCurrentStateVsmMeta({ customerName: event.target.value })}
                    placeholder="Customer"
                  />
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="vsm-product-family">Product Family</label>
                <input
                  id="vsm-product-family"
                  value={vsmMeta.productFamily}
                  disabled={currentStateLocked}
                  onChange={(event) => updateCurrentStateVsmMeta({ productFamily: event.target.value })}
                  placeholder="e.g., New Client Onboarding"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="vsm-demand">Demand / Day</label>
                  <input
                    id="vsm-demand"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={vsmMeta.demandPerDay || ''}
                    onChange={(event) => {
                      const demand = event.target.value === '' ? 0 : Number(event.target.value);
                      updateCurrentStateVsmMeta({
                        demandPerDay: demand,
                        taktTimeMinutes: computeTakt(demand, vsmMeta.availableMinutesPerDay),
                      });
                    }}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="vsm-available">Minutes / Day</label>
                  <input
                    id="vsm-available"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={vsmMeta.availableMinutesPerDay || ''}
                    onChange={(event) => {
                      const minutes = event.target.value === '' ? 0 : Number(event.target.value);
                      updateCurrentStateVsmMeta({
                        availableMinutesPerDay: minutes,
                        taktTimeMinutes: computeTakt(vsmMeta.demandPerDay, minutes),
                      });
                    }}
                  />
                </div>
              </div>
              <p className="text-sm"><strong>Takt:</strong> {vsmMeta.taktTimeMinutes || 0} min/unit</p>
            </div>

            <div className="tool-help-card" aria-live="polite">
              <h5>{STEP_TYPE_INFO[selectedTool].label}</h5>
              <p>{STEP_TYPE_INFO[selectedTool].description}</p>
              <p>
                <strong>Placement:</strong> {STEP_TYPE_INFO[selectedTool].placement}
              </p>
            </div>

            <div className="tool-help-card flow-legend-card" aria-live="polite">
              <h5>Flow Legend</h5>
              <p><strong>Solid line:</strong> material flow</p>
              <p><strong>Dashed line:</strong> information flow</p>
              <p>
                When two lines use the same anchor, that is intentional: one can represent product movement while the other
                represents scheduling or signal flow.
              </p>
            </div>

            <div className="tool-help-card filter-card" aria-live="polite">
              <h5>Filter View</h5>
              <div className="form-group">
                <label htmlFor="filter-team">Team</label>
                <select
                  id="filter-team"
                  value={teamFilter}
                  onChange={(event) => setTeamFilter(event.target.value)}
                >
                  <option value="">All teams</option>
                  {allTeams.map((team) => (
                    <option key={team} value={team}>{team}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="filter-program">Program</label>
                <select
                  id="filter-program"
                  value={programFilter}
                  onChange={(event) => setProgramFilter(event.target.value)}
                >
                  <option value="">All programs</option>
                  {allPrograms.map((program) => (
                    <option key={program} value={program}>{program}</option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="btn-secondary filter-clear"
                onClick={() => {
                  setTeamFilter('');
                  setProgramFilter('');
                }}
              >
                Clear Filters
              </button>
            </div>

            <div className="tool-help-card checklist-card">
              <h5>VSM Completeness</h5>
              <p className={`text-sm checklist-item ${checklist.boundaries ? 'ok' : 'missing'}`}>Supplier and customer named</p>
              <p className={`text-sm checklist-item ${checklist.productFamily ? 'ok' : 'missing'}`}>Product family named</p>
              <p className={`text-sm checklist-item ${checklist.taktInputs ? 'ok' : 'missing'}`}>Demand and available time captured</p>
              <p className={`text-sm checklist-item ${checklist.processCount ? 'ok' : 'missing'}`}>Process blocks defined</p>
              <p className={`text-sm checklist-item ${checklist.processMetrics ? 'ok' : 'missing'}`}>Data-box metrics complete</p>
              <p className={`text-sm checklist-item ${checklist.processFunctions ? 'ok' : 'missing'}`}>Process functions captured</p>
              <p className={`text-sm checklist-item ${checklist.inventoryData ? 'ok' : 'missing'}`}>Inventory/queue on material flow</p>
              <p className={`text-sm checklist-item ${checklist.infoFlowData ? 'ok' : 'missing'}`}>Cadence on information flow</p>
              <p className={`text-sm checklist-item ${checklist.pacemaker ? 'ok' : 'missing'}`}>Pacemaker selected</p>
            </div>

            <div className="tool-help-card checklist-card">
              <h5>Kaizen Bursts</h5>
              <div className="form-group">
                <label htmlFor="kaizen-note">Improvement Note</label>
                <input
                  id="kaizen-note"
                  value={newBurstNote}
                  onChange={(event) => setNewBurstNote(event.target.value)}
                  placeholder="Describe improvement opportunity"
                />
              </div>

              <div className="kaizen-actions-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => addKaizenBurst('map', undefined, newBurstNote)}
                >
                  Add Map Burst
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!selectedStepId && !selectedConnectionId}
                  onClick={() =>
                    addKaizenBurst(
                      selectedStepId ? 'step' : 'connection',
                      selectedStepId || selectedConnectionId || undefined,
                      newBurstNote
                    )
                  }
                >
                  Add Targeted
                </button>
              </div>

              <button type="button" className="btn-primary" onClick={generateKaizenBurstsFromGaps}>
                Generate From Gaps
              </button>

              <div className="kaizen-list">
                {kaizenBursts.length === 0 ? (
                  <p className="text-sm">No bursts yet.</p>
                ) : (
                  kaizenBursts.map((burst) => (
                    <div key={burst.id} className="kaizen-item">
                      <p className="text-sm"><strong>{burst.targetType}</strong>: {burst.note}</p>
                      <button type="button" className="function-chip-remove" onClick={() => removeKaizenBurst(burst.id)}>×</button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>

          <div
            className="sidebar-resize-edge"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize tools sidebar"
            onPointerDown={(event) => {
              event.preventDefault();
              sidebarDragStartXRef.current = event.clientX;
              sidebarDragStartWidthRef.current = sidebarWidth;
              setIsSidebarResizing(true);
            }}
          />

        </div>

        <main
          className={`canvas-main ${isDropActive ? 'drop-active' : ''}`}
          ref={canvasMainRef}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            setIsDropActive(true);
          }}
          onDragLeave={() => setIsDropActive(false)}
          onDrop={addStepFromDrop}
        >
          <Stage
            ref={stageRef}
            width={canvasSize.width}
            height={canvasSize.height}
            className="konva-stage"
            onMouseDown={(evt) => {
              if (evt.target === evt.target.getStage()) {
                setSelectedStepId(null);
                setSelectedConnectionId(null);
                setPendingAnchor(null);
                setPreviewPointer(null);
              }
            }}
            onMouseMove={(evt) => {
              if (!pendingAnchor) return;
              const pointer = evt.target.getStage()?.getPointerPosition();
              if (!pointer) return;
              setPreviewPointer({ x: pointer.x, y: pointer.y });
            }}
          >
            <Layer>
              <Group listening={false}>
                <Rect x={supplierBoxX} y={boundaryBoxY} width={120} height={42} fill="#fffefb" stroke="#b9b2a1" cornerRadius={8} />
                <Text
                  x={supplierBoxX + 6}
                  y={boundaryBoxY + 6}
                  width={108}
                  text={truncateText(vsmMeta.supplierName || 'Supplier', 22)}
                  fontSize={12}
                  align="center"
                  fill="#3a3a3a"
                />
                <Rect x={customerBoxX} y={boundaryBoxY} width={120} height={42} fill="#fffefb" stroke="#b9b2a1" cornerRadius={8} />
                <Text
                  x={customerBoxX + 6}
                  y={boundaryBoxY + 6}
                  width={108}
                  text={truncateText(vsmMeta.customerName || 'Customer', 22)}
                  fontSize={12}
                  align="center"
                  fill="#3a3a3a"
                />

                {firstProcess && (() => {
                  const firstAnchor = getAnchorPosition(firstProcess, 'left');
                  return (
                    <Arrow
                      points={[supplierBoxX + 120, boundaryCenterY, firstAnchor.x, firstAnchor.y]}
                      stroke="#4b5563"
                      fill="#4b5563"
                      strokeWidth={2}
                      pointerLength={8}
                      pointerWidth={8}
                      lineCap="round"
                      lineJoin="round"
                    />
                  );
                })()}

                {lastProcess && (() => {
                  const lastAnchor = getAnchorPosition(lastProcess, 'right');
                  return (
                    <Arrow
                      points={[lastAnchor.x, lastAnchor.y, customerBoxX, boundaryCenterY]}
                      stroke="#4b5563"
                      fill="#4b5563"
                      strokeWidth={2}
                      pointerLength={8}
                      pointerWidth={8}
                      lineCap="round"
                      lineJoin="round"
                    />
                  );
                })()}
              </Group>

              <Group listening={false}>
                <Rect
                  x={18}
                  y={canvasSize.height - 84}
                  width={canvasSize.width - 36}
                  height={66}
                  fill="#fffefb"
                  stroke="#d8cfbc"
                  strokeWidth={1}
                  cornerRadius={10}
                />
                <Text x={28} y={canvasSize.height - 78} width={180} text="Timeline" fontSize={11} fill="#556" />

                {(() => {
                  if (orderedProcesses.length === 0 || totalTimelineUnits <= 0) return null;

                  const barX = 28;
                  const barW = canvasSize.width - 56;
                  const barY = canvasSize.height - 54;
                  const barH = 18;
                  let cursor = barX;

                  return (
                    <Group>
                      {orderedProcesses.map((processStep, index) => {
                        const incomingQueue = (stream?.map_json.connections || [])
                          .filter((connection) => connection.type === 'material' && connection.toStepId === processStep.id)
                          .reduce((sum, connection) => sum + (connection.queueDays || 0), 0);
                        const processCt = processStep.cycleTime || 0;

                        const queueWidth = Math.max(0, (incomingQueue / totalTimelineUnits) * barW);
                        const processWidth = Math.max(2, (processCt / totalTimelineUnits) * barW);

                        const queueSeg = queueWidth > 0 ? (
                          <Rect
                            key={`queue-${processStep.id}`}
                            x={cursor}
                            y={barY}
                            width={queueWidth}
                            height={barH}
                            fill="#d9d9d9"
                          />
                        ) : null;

                        cursor += queueWidth;

                        const processSeg = (
                          <Rect
                            key={`process-${processStep.id}`}
                            x={cursor}
                            y={barY}
                            width={processWidth}
                            height={barH}
                            fill="#1f7a8c"
                            opacity={0.9}
                          />
                        );

                        const label = (
                          <Text
                            key={`label-${processStep.id}`}
                            x={cursor}
                            y={barY + 20}
                            width={Math.max(processWidth, 70)}
                            text={truncateText(processStep.name, 12)}
                            fontSize={9}
                            fill="#4b5563"
                          />
                        );

                        cursor += processWidth;
                        return (
                          <Group key={`tl-${processStep.id}-${index}`}>
                            {queueSeg}
                            {processSeg}
                            {label}
                          </Group>
                        );
                      })}

                      <Text
                        x={barX}
                        y={barY - 14}
                        width={barW}
                        text={`Queue ${totalQueueForTimeline.toFixed(1)} d  |  VA ${totalCycleMinutes.toFixed(1)} min`}
                        fontSize={10}
                        fill="#374151"
                      />
                    </Group>
                  );
                })()}
              </Group>

              {stream.map_json.connections.map((connection) => {
                const fromStep = getStepById(connection.fromStepId);
                const toStep = getStepById(connection.toStepId);
                if (!fromStep || !toStep) return null;

                const connectionVisible = stepMatchesFilter(fromStep) && stepMatchesFilter(toStep);

                const from = getAnchorPosition(fromStep, (connection.fromSide || 'right') as AnchorSide);
                const to = getAnchorPosition(toStep, (connection.toSide || 'left') as AnchorSide);
                const midX = (from.x + to.x) / 2;
                const midY = (from.y + to.y) / 2;
                const laneKey = getConnectionLaneKey(connection);
                const laneSiblings = stream.map_json.connections.filter(
                  (candidate) => getConnectionLaneKey(candidate) === laneKey
                );
                const laneIndex = laneSiblings.findIndex((candidate) => candidate.id === connection.id);
                const laneOffset = (laneIndex - (laneSiblings.length - 1) / 2) * 18;

                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const length = Math.max(1, Math.hypot(dx, dy));
                const perpX = -dy / length;
                const perpY = dx / length;
                const laneMidX = midX + perpX * laneOffset;
                const laneMidY = midY + perpY * laneOffset;

                const connectionPoints =
                  laneOffset === 0
                    ? [from.x, from.y, to.x, to.y]
                    : [from.x, from.y, laneMidX, laneMidY, to.x, to.y];
                const isInfo = connection.type === 'info';
                const baseColor = isInfo ? '#1d4f91' : '#4b5563';
                const activeColor = '#4ea8de';

                return (
                  <Group key={connection.id}>
                    <Arrow
                      points={connectionPoints}
                      stroke={
                        selectedConnectionId === connection.id
                          ? activeColor
                          : glowConnectionId === connection.id
                            ? activeColor
                            : baseColor
                      }
                      fill={
                        selectedConnectionId === connection.id
                          ? activeColor
                          : glowConnectionId === connection.id
                            ? activeColor
                            : baseColor
                      }
                      strokeWidth={glowConnectionId === connection.id ? 2.5 + glowIntensity * 0.9 : 2.5}
                      dash={isInfo ? [9, 7] : undefined}
                      pointerLength={8}
                      pointerWidth={8}
                      tension={laneOffset === 0 ? 0 : 0.26}
                      lineCap="round"
                      lineJoin="round"
                      shadowColor={activeColor}
                      shadowBlur={
                        selectedConnectionId === connection.id
                          ? 10
                          : glowConnectionId === connection.id
                            ? 4 + glowIntensity * 18
                            : 0
                      }
                      shadowOpacity={
                        selectedConnectionId === connection.id
                          ? 0.45
                          : glowConnectionId === connection.id
                            ? glowIntensity * 0.6
                            : 0
                      }
                      opacity={
                        !connectionVisible
                          ? 0.14
                          : glowConnectionId === connection.id
                            ? 0.65 + glowIntensity * 0.35
                            : 1
                      }
                      hitStrokeWidth={16}
                      onMouseDown={(event) => {
                        event.cancelBubble = true;
                      }}
                      onClick={(event) => {
                        event.cancelBubble = true;
                        setSelectedConnectionId(connection.id);
                        setSelectedStepId(null);
                        setPendingAnchor(null);
                        setPreviewPointer(null);
                      }}
                      onTap={(event) => {
                        event.cancelBubble = true;
                        setSelectedConnectionId(connection.id);
                        setSelectedStepId(null);
                        setPendingAnchor(null);
                        setPreviewPointer(null);
                      }}
                    />

                    {connection.type === 'material' && (
                      <>
                        <Line
                          points={getTrianglePoints(laneMidX, laneMidY, 10)}
                          closed
                          fill="#ffffff"
                          stroke="#4b5563"
                          strokeWidth={1.5}
                          opacity={connectionVisible ? 0.95 : 0.35}
                          listening={false}
                        />
                        <Text
                          x={laneMidX - 42}
                          y={laneMidY + 14}
                          width={84}
                          text={`${connection.inventoryUnits || 0} u | ${connection.queueDays || 0} d`}
                          fontSize={10}
                          fill="#334155"
                          align="center"
                          opacity={connectionVisible ? 0.95 : 0.35}
                          listening={false}
                        />
                      </>
                    )}

                    {connection.type === 'info' && Boolean(connection.scheduleCadence) && (
                      <Text
                        x={laneMidX - 52}
                        y={laneMidY - 18}
                        width={104}
                        text={connection.scheduleCadence || ''}
                        fontSize={10}
                        fill="#1d4f91"
                        align="center"
                        opacity={connectionVisible ? 0.95 : 0.35}
                        listening={false}
                      />
                    )}

                    {buildPhase === 'future' && Boolean(connection.futureFlowType) && (
                      <Rect
                        x={laneMidX - 50}
                        y={laneMidY - 30}
                        width={100}
                        height={14}
                        fill="#fff7d6"
                        stroke="#d2b24a"
                        cornerRadius={6}
                        opacity={connectionVisible ? 0.95 : 0.35}
                        listening={false}
                      />
                    )}

                    {buildPhase === 'future' && Boolean(connection.futureFlowType) && (
                      <Text
                        x={laneMidX - 48}
                        y={laneMidY - 28}
                        width={96}
                        text={(connection.futureFlowType || '').toUpperCase()}
                        fontSize={9}
                        fill="#7a5b12"
                        align="center"
                        opacity={connectionVisible ? 0.95 : 0.35}
                        listening={false}
                      />
                    )}
                  </Group>
                );
              })}

              {pendingAnchor && previewPointer && (() => {
                const pendingStep = getStepById(pendingAnchor.stepId);
                if (!pendingStep) return null;
                const from = getAnchorPosition(pendingStep, pendingAnchor.side);

                return (
                  <Arrow
                    key="preview-connection"
                    points={[from.x, from.y, previewPointer.x, previewPointer.y]}
                    stroke="#4ea8de"
                    fill="#4ea8de"
                    strokeWidth={2}
                    dash={[8, 6]}
                    pointerLength={7}
                    pointerWidth={7}
                    lineCap="round"
                    lineJoin="round"
                    shadowColor="#4ea8de"
                    shadowBlur={10}
                    shadowOpacity={0.35}
                  />
                );
              })()}

              {kaizenBursts.map((burst) => {
                if (burst.targetType === 'step' && burst.targetId) {
                  const step = getStepById(burst.targetId);
                  if (!step) return null;
                  return (
                    <Group key={burst.id} listening={false}>
                      <Circle x={step.x + STEP_W + 10} y={step.y - 6} radius={9} fill="#f59e0b" stroke="#b45309" />
                      <Text x={step.x + STEP_W + 4} y={step.y - 12} width={12} text="K" fontSize={9} fill="#fff" align="center" />
                    </Group>
                  );
                }

                if (burst.targetType === 'connection' && burst.targetId) {
                  const connection = (stream?.map_json.connections || []).find((item) => item.id === burst.targetId);
                  if (!connection) return null;
                  const fromStep = getStepById(connection.fromStepId);
                  const toStep = getStepById(connection.toStepId);
                  if (!fromStep || !toStep) return null;
                  const from = getAnchorPosition(fromStep, (connection.fromSide || 'right') as AnchorSide);
                  const to = getAnchorPosition(toStep, (connection.toSide || 'left') as AnchorSide);
                  const x = (from.x + to.x) / 2;
                  const y = (from.y + to.y) / 2 - 14;
                  return (
                    <Group key={burst.id} listening={false}>
                      <Circle x={x} y={y} radius={9} fill="#f59e0b" stroke="#b45309" />
                      <Text x={x - 6} y={y - 6} width={12} text="K" fontSize={9} fill="#fff" align="center" />
                    </Group>
                  );
                }

                if (burst.targetType === 'map') {
                  return (
                    <Group key={burst.id} listening={false}>
                      <Circle x={canvasSize.width - 20} y={86} radius={9} fill="#f59e0b" stroke="#b45309" />
                      <Text x={canvasSize.width - 26} y={80} width={12} text="K" fontSize={9} fill="#fff" align="center" />
                    </Group>
                  );
                }

                return null;
              })}

              {stream.map_json.steps.map((step) => (
                (() => {
                  const stepVisible = stepMatchesFilter(step);
                  return (
                <Group
                  key={step.id}
                  x={step.x}
                  y={step.y}
                  draggable={!currentStateLocked}
                  onClick={() => {
                    setSelectedStepId(step.id);
                    setSelectedConnectionId(null);
                  }}
                  onTap={() => {
                    setSelectedStepId(step.id);
                    setSelectedConnectionId(null);
                  }}
                  onMouseEnter={() => setHoveredStepId(step.id)}
                  onMouseLeave={() => setHoveredStepId((current) => (current === step.id ? null : current))}
                  onDragMove={(event) => {
                    const placed = resolveStepPlacement(event.target.x(), event.target.y(), step.id);
                    event.target.position({ x: placed.x, y: placed.y });
                    setStream({
                      ...stream,
                      map_json: {
                        ...stream.map_json,
                        steps: stream.map_json.steps.map((currentStep) =>
                          currentStep.id === step.id ? { ...currentStep, x: placed.x, y: placed.y } : currentStep
                        ),
                      },
                    });
                  }}
                  onDragEnd={(event) => {
                    const placed = resolveStepPlacement(event.target.x(), event.target.y(), step.id);
                    event.target.position({ x: placed.x, y: placed.y });
                    setStream({
                      ...stream,
                      map_json: {
                        ...stream.map_json,
                        steps: stream.map_json.steps.map((currentStep) =>
                          currentStep.id === step.id ? { ...currentStep, x: placed.x, y: placed.y } : currentStep
                        ),
                      },
                    });
                  }}
                >
                  <Rect
                    width={STEP_W}
                    height={STEP_H}
                    fill={STEP_COLORS[step.type]?.fill || STEP_COLORS.process.fill}
                    stroke={selectedStepId === step.id ? '#4ea8de' : STEP_COLORS[step.type]?.stroke || STEP_COLORS.process.stroke}
                    strokeWidth={2}
                    cornerRadius={8}
                    shadowColor={selectedStepId === step.id ? '#4ea8de' : '#000000'}
                    shadowBlur={selectedStepId === step.id ? 18 : 0}
                    shadowOpacity={selectedStepId === step.id ? 0.45 : 0}
                    opacity={stepVisible ? 1 : 0.22}
                  />
                  <Text
                    x={8}
                    y={16}
                    width={STEP_W - 16}
                    text={truncateText(step.name, 28)}
                    fontSize={13}
                    fontStyle="bold"
                    fill={STEP_COLORS[step.type]?.text || '#ffffff'}
                    align="center"
                    verticalAlign="middle"
                    opacity={stepVisible ? 1 : 0.28}
                    listening={false}
                  />

                  {step.functions && step.functions.length > 0 && (
                    <>
                      <Rect
                        x={16}
                        y={42}
                        width={STEP_W - 32}
                        height={1}
                        fill={STEP_COLORS[step.type]?.text || '#ffffff'}
                        opacity={0.35}
                        listening={false}
                      />
                      <Text
                        x={10}
                        y={49}
                        width={STEP_W - 20}
                        text={`${step.functions.length} function${step.functions.length === 1 ? '' : 's'}`}
                        fontSize={11}
                        fill={STEP_COLORS[step.type]?.text || '#ffffff'}
                        align="center"
                        verticalAlign="middle"
                        opacity={stepVisible ? 0.92 : 0.3}
                        listening={false}
                      />
                    </>
                  )}

                  {drawerStepId === step.id && step.functions && step.functions.length > 0 && (() => {
                    const lineHeight = 16;
                    const drawerPadding = 8;
                    const drawerHeight = drawerPadding * 2 + step.functions.length * lineHeight;
                    const visibleHeight = drawerHeight * drawerProgress;

                    return (
                      <Group
                        x={0}
                        y={STEP_H + 6}
                        clipX={0}
                        clipY={0}
                        clipWidth={STEP_W}
                        clipHeight={visibleHeight}
                        listening={false}
                      >
                        <Rect
                          x={0}
                          y={0}
                          width={STEP_W}
                          height={drawerHeight}
                          fill="#fffefb"
                          stroke="#d8cfbc"
                          strokeWidth={1}
                          cornerRadius={8}
                          shadowColor="#4ea8de"
                          shadowBlur={8 * drawerProgress}
                          shadowOpacity={0.18 * drawerProgress}
                          opacity={drawerProgress}
                        />
                        <Text
                          x={8}
                          y={8}
                          width={STEP_W - 16}
                          text={step.functions
                            .map((fn) => {
                              const teams = fn.teams.length > 0 ? ` [Teams: ${fn.teams.join(', ')}]` : '';
                              const programs = fn.programs.length > 0 ? ` [Programs: ${fn.programs.join(', ')}]` : '';
                              return `• ${fn.name}${teams}${programs}`;
                            })
                            .join('\n')}
                          fontSize={11}
                          lineHeight={1.35}
                          fill="#24424a"
                          opacity={drawerProgress}
                        />
                      </Group>
                    );
                  })()}

                  {!currentStateLocked && (hoveredStepId === step.id || pendingAnchor?.stepId === step.id) &&
                    (['top', 'right', 'bottom', 'left'] as AnchorSide[]).map((side) => {
                    const localPosition =
                      side === 'top'
                        ? { x: STEP_W / 2, y: 0 }
                        : side === 'right'
                          ? { x: STEP_W, y: STEP_H / 2 }
                          : side === 'bottom'
                            ? { x: STEP_W / 2, y: STEP_H }
                            : { x: 0, y: STEP_H / 2 };

                    const isPending = pendingAnchor?.stepId === step.id && pendingAnchor?.side === side;

                      return (
                        <Circle
                          key={`${step.id}-${side}`}
                          x={localPosition.x}
                          y={localPosition.y}
                          radius={ANCHOR_RADIUS}
                          fill={isPending ? '#4ea8de' : '#ffffff'}
                          stroke="#4ea8de"
                          strokeWidth={2}
                          shadowColor="#4ea8de"
                          shadowBlur={isPending ? 12 : 0}
                          shadowOpacity={isPending ? 0.5 : 0}
                          onMouseDown={(event) => {
                            event.cancelBubble = true;
                            handleAnchorClick(step.id, side);
                          }}
                          onClick={(event) => {
                            event.cancelBubble = true;
                          }}
                          onTap={(event) => {
                            event.cancelBubble = true;
                            handleAnchorClick(step.id, side);
                          }}
                        />
                      );
                    })}
                </Group>
                  );
                })()
              ))}
            </Layer>
          </Stage>
        </main>

        <div
          ref={panelShellRef}
          className={`canvas-panel-shell ${isPanelResizing ? 'is-resizing' : ''}`}
          style={{ width: `${panelWidth}px` }}
        >
          <div
            className="panel-resize-edge"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize properties panel"
            onPointerDown={(event) => {
              event.preventDefault();
              panelDragStartXRef.current = event.clientX;
              panelDragStartWidthRef.current = panelWidth;
              setIsPanelResizing(true);
            }}
          />

          <aside className="canvas-panel">
            <h3>Properties</h3>
            {error && <div className="error-message">{error}</div>}
            {notice && <div className="notice-message">{notice}</div>}

          {!selectedStep ? (
            selectedConnection ? (
              <div className="properties-form">
                <p className="text-sm">Selected connection</p>
                <p className="text-sm">
                  {selectedConnection.fromStepId}{' -> '}{selectedConnection.toStepId}
                </p>

                <div className="form-group">
                  <label htmlFor="connection-type">Flow Type</label>
                  <select
                    id="connection-type"
                    value={selectedConnection.type}
                    disabled={currentStateLocked}
                    onChange={(event) => updateCurrentStateConnection({ type: event.target.value as Connection['type'] })}
                  >
                    <option value="material">Material Flow</option>
                    <option value="info">Information Flow</option>
                  </select>
                </div>

                {selectedConnection.type === 'material' ? (
                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="connection-inventory">Inventory Units</label>
                      <input
                        id="connection-inventory"
                        type="number"
                        min={0}
                        disabled={currentStateLocked}
                        value={selectedConnection.inventoryUnits ?? ''}
                        onChange={(event) =>
                          updateCurrentStateConnection({
                            inventoryUnits: event.target.value === '' ? 0 : Number(event.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="connection-queue">Queue Days</label>
                      <input
                        id="connection-queue"
                        type="number"
                        min={0}
                        step="0.1"
                        disabled={currentStateLocked}
                        value={selectedConnection.queueDays ?? ''}
                        onChange={(event) =>
                          updateCurrentStateConnection({
                            queueDays: event.target.value === '' ? 0 : Number(event.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <div className="form-group">
                    <label htmlFor="connection-cadence">Schedule Cadence</label>
                    <input
                      id="connection-cadence"
                      disabled={currentStateLocked}
                      value={selectedConnection.scheduleCadence || ''}
                      onChange={(event) => updateCurrentStateConnection({ scheduleCadence: event.target.value })}
                      placeholder="e.g., Daily at 10:00"
                    />
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="connection-future-flow">Future Flow Strategy</label>
                  <select
                    id="connection-future-flow"
                    value={selectedConnection.futureFlowType || ''}
                    disabled={buildPhase !== 'future'}
                    onChange={(event) =>
                      updateSelectedConnection({
                        futureFlowType: event.target.value as Connection['futureFlowType'],
                      })
                    }
                  >
                    <option value="">Not set</option>
                    <option value="fifo">FIFO</option>
                    <option value="supermarket">Supermarket</option>
                    <option value="kanban">Kanban</option>
                  </select>
                  {buildPhase !== 'future' && (
                    <p className="text-sm lock-note">Switch to Future State to set target-flow strategy.</p>
                  )}
                </div>

                <button className="btn-danger" onClick={deleteSelectedConnection} disabled={currentStateLocked}>
                  Delete Connection
                </button>
              </div>
            ) : (
              <p className="text-sm">Select a step or connection to edit.</p>
            )
          ) : (
            <div className="properties-form">
              <div className="form-group">
                <label htmlFor="step-name">Step Name</label>
                <input
                  id="step-name"
                  disabled={currentStateLocked}
                  value={selectedStep.name}
                  onChange={(event) => updateCurrentStateStep({ name: event.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="step-owner">Owner</label>
                <input
                  id="step-owner"
                  disabled={currentStateLocked}
                  value={selectedStep.owner || ''}
                  onChange={(event) => updateCurrentStateStep({ owner: event.target.value })}
                  placeholder="Role or team"
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="step-changeover">Changeover</label>
                  <input
                    id="step-changeover"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={selectedStep.changeover ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        changeover: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="step-uptime">Uptime %</label>
                  <input
                    id="step-uptime"
                    type="number"
                    min={0}
                    max={100}
                    disabled={currentStateLocked}
                    value={selectedStep.uptime ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        uptime: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="step-operators">Operators</label>
                  <input
                    id="step-operators"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={selectedStep.operators ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        operators: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="step-fpy">FPY %</label>
                  <input
                    id="step-fpy"
                    type="number"
                    min={0}
                    max={100}
                    disabled={currentStateLocked}
                    value={selectedStep.firstPassYield ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        firstPassYield: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="step-batch">Batch Size</label>
                <input
                  id="step-batch"
                  type="number"
                  min={0}
                  disabled={currentStateLocked}
                  value={selectedStep.batchSize ?? ''}
                  onChange={(event) =>
                    updateCurrentStateStep({
                      batchSize: event.target.value === '' ? undefined : Number(event.target.value),
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="step-function-input">Functions</label>
                <div className="function-input-row">
                  <input
                    id="step-function-input"
                    disabled={currentStateLocked}
                    value={newFunctionInput}
                    onChange={(event) => setNewFunctionInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        addFunctionToSelectedStep();
                      }
                    }}
                    placeholder="Add a function"
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={currentStateLocked}
                    onClick={addFunctionToSelectedStep}
                  >
                    Add
                  </button>
                </div>
                <div className="function-chips" aria-live="polite">
                  {(selectedStep.functions || []).length === 0 ? (
                    <span className="text-sm">No functions yet.</span>
                  ) : (
                    (selectedStep.functions || []).map((fn, index) => (
                      <span
                        key={fn.id}
                        className={`function-chip ${selectedFunctionIndex === index ? 'is-active' : ''}`}
                        onClick={() => setSelectedFunctionIndex(index)}
                      >
                        {fn.name}
                        <button
                          type="button"
                          className="function-chip-remove"
                          aria-label={`Remove ${fn.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            removeFunctionFromSelectedStep(index);
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {selectedFunction && (
                  <div className="function-meta-grid">
                    <div className="form-group">
                      <label htmlFor="function-teams">Teams Involved</label>
                      <input
                        id="function-teams"
                        disabled={currentStateLocked}
                        value={selectedFunction.teams.join(', ')}
                        onChange={(event) =>
                          updateSelectedFunctionDetails({ teams: parseTagList(event.target.value) })
                        }
                        placeholder="e.g., Sales, Ops, Finance"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="function-programs">Programs Used</label>
                      <input
                        id="function-programs"
                        disabled={currentStateLocked}
                        value={selectedFunction.programs.join(', ')}
                        onChange={(event) =>
                          updateSelectedFunctionDetails({ programs: parseTagList(event.target.value) })
                        }
                        placeholder="e.g., Salesforce, NetSuite"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="step-cycle">Cycle Time</label>
                  <input
                    id="step-cycle"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={selectedStep.cycleTime ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        cycleTime: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="step-wait">Wait Time</label>
                  <input
                    id="step-wait"
                    type="number"
                    min={0}
                    disabled={currentStateLocked}
                    value={selectedStep.waitTime ?? ''}
                    onChange={(event) =>
                      updateCurrentStateStep({
                        waitTime: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <label className="text-sm pacemaker-row">
                <input
                  type="checkbox"
                  disabled={currentStateLocked}
                  checked={vsmMeta.pacemakerStepId === selectedStep.id}
                  onChange={(event) =>
                    updateCurrentStateVsmMeta({ pacemakerStepId: event.target.checked ? selectedStep.id : undefined })
                  }
                />
                Set as pacemaker process
              </label>

              <div className="tool-help-card timeline-card">
                <h5>Timeline Snapshot</h5>
                <p className="text-sm"><strong>Total Queue:</strong> {totalQueueDays.toFixed(1)} days</p>
                <p className="text-sm"><strong>Total VA:</strong> {totalCycleMinutes.toFixed(1)} min</p>
              </div>

              <button className="btn-danger" onClick={deleteSelectedStep} disabled={currentStateLocked}>
                Delete Step
              </button>
            </div>
          )}
          </aside>
        </div>
      </div>
    </div>
  );
};
