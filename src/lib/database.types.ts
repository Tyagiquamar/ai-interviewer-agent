export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      interview_sessions: {
        Row: {
          id: string;
          status: string;
          created_at: string;
          updated_at: string;
          evaluation_json: Json | null;
          job_description: string | null;
          resume_text: string | null;
          agent_state_json: Json | null;
        };
        Insert: {
          id?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
          evaluation_json?: Json | null;
          job_description?: string | null;
          resume_text?: string | null;
          agent_state_json?: Json | null;
        };
        Update: {
          id?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
          evaluation_json?: Json | null;
          job_description?: string | null;
          resume_text?: string | null;
          agent_state_json?: Json | null;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          session_id: string;
          role: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          role: string;
          content: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          role?: string;
          content?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "interview_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
