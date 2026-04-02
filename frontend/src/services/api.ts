import axios from 'axios';
import type { User, ValueStream } from '../types/index';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const apiClient = axios.create({
  baseURL: API_BASE,
});

// Add token to requests
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authService = {
  login: async (email: string, password: string): Promise<{ user: User; token: string }> => {
    const response = await apiClient.post('/auth/login', { email, password });
    return response.data;
  },

  register: async (email: string, name: string, password: string): Promise<{ user: User; token: string }> => {
    const response = await apiClient.post('/auth/register', { email, name, password });
    return response.data;
  },
};

export const valueStreamService = {
  getAll: async (): Promise<ValueStream[]> => {
    const response = await apiClient.get('/value-streams');
    return response.data;
  },

  getById: async (id: number): Promise<ValueStream> => {
    const response = await apiClient.get(`/value-streams/${id}`);
    return response.data;
  },

  create: async (name: string, description: string, department: string): Promise<ValueStream> => {
    const response = await apiClient.post('/value-streams', { name, description, department });
    return response.data;
  },

  update: async (id: number, updates: Partial<ValueStream>): Promise<ValueStream> => {
    const response = await apiClient.put(`/value-streams/${id}`, updates);
    return response.data;
  },

  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/value-streams/${id}`);
  },

  duplicate: async (id: number, newName: string, isCurrentState: boolean = false): Promise<ValueStream> => {
    const response = await apiClient.post(`/value-streams/${id}/duplicate`, { newName, isCurrentState });
    return response.data;
  },
};
