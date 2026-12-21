import { CallRecord } from '@green-api/whatsapp-calls';
import { createSlice, PayloadAction } from '@reduxjs/toolkit';

import { RootState } from 'store';

export interface DeskState {
  calls: CallRecord[];
  /** The call whose sound this tab holds. */
  myCallId: string | null;
  /** Calls another operator took from this tab; cleared when the call changes again. */
  takenCallIds: string[];
  pollError: string | null;
}

const initialState: DeskState = {
  calls: [],
  myCallId: null,
  takenCallIds: [],
  pollError: null,
};

const deskSlice = createSlice({
  name: 'deskSlice',
  initialState,
  reducers: {
    setCalls: (state, action: PayloadAction<CallRecord[]>) => {
      const ids = new Set(action.payload.map((call) => call.callId));
      state.calls = action.payload;
      state.takenCallIds = state.takenCallIds.filter((id) => ids.has(id));
      if (state.myCallId && !ids.has(state.myCallId)) state.myCallId = null;
    },
    setMyCall: (state, action: PayloadAction<string | null>) => {
      state.myCallId = action.payload;
    },
    markTaken: (state, action: PayloadAction<string>) => {
      if (!state.takenCallIds.includes(action.payload)) state.takenCallIds.push(action.payload);
    },
    clearTaken: (state, action: PayloadAction<string>) => {
      state.takenCallIds = state.takenCallIds.filter((id) => id !== action.payload);
    },
    setPollError: (state, action: PayloadAction<string | null>) => {
      state.pollError = action.payload;
    },
  },
});

export const { setCalls, setMyCall, markTaken, clearTaken, setPollError } = deskSlice.actions;

export const selectDesk = (state: RootState) => state.deskReducer;

export default deskSlice.reducer;
