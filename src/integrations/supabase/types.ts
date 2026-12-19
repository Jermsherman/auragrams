export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      artist_profiles: {
        Row: {
          artist_handle: string | null
          artist_name: string
          bio: string | null
          created_at: string
          id: string
          links: NonNullable<Json>
          profile_image_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artist_handle?: string | null
          artist_name: string
          bio?: string | null
          created_at?: string
          id?: string
          links?: NonNullable<Json>
          profile_image_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          artist_handle?: string | null
          artist_name?: string
          bio?: string | null
          created_at?: string
          id?: string
          links?: NonNullable<Json>
          profile_image_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artist_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artist_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_usage: {
        Row: {
          count: number
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day: string
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      aura_comments: {
        Row: {
          aura_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aura_id: string
          author_id: string
          body: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          aura_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aura_comments_aura_id_fkey"
            columns: ["aura_id"]
            isOneToOne: false
            referencedRelation: "auras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aura_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aura_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      aura_reactions: {
        Row: {
          anon_key: string | null
          aura_id: string
          created_at: string
          id: string
          profile_id: string | null
          reaction: string
        }
        ComputedFields: never
        Insert: {
          anon_key?: string | null
          aura_id: string
          created_at?: string
          id?: string
          profile_id?: string | null
          reaction?: string
        }
        Update: {
          anon_key?: string | null
          aura_id?: string
          created_at?: string
          id?: string
          profile_id?: string | null
          reaction?: string
        }
        Relationships: [
          {
            foreignKeyName: "aura_reactions_aura_id_fkey"
            columns: ["aura_id"]
            isOneToOne: false
            referencedRelation: "auras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aura_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aura_reactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      auracles: {
        Row: {
          artist_profile_id: string | null
          aura_ids: NonNullable<Json>
          created_at: string
          description: string | null
          id: string
          project_type: string | null
          public_artist_name: string | null
          public_handle: string | null
          title: string
          updated_at: string
          user_id: string
          visibility_mode: string
        }
        ComputedFields: never
        Insert: {
          artist_profile_id?: string | null
          aura_ids?: NonNullable<Json>
          created_at?: string
          description?: string | null
          id?: string
          project_type?: string | null
          public_artist_name?: string | null
          public_handle?: string | null
          title: string
          updated_at?: string
          user_id: string
          visibility_mode?: string
        }
        Update: {
          artist_profile_id?: string | null
          aura_ids?: NonNullable<Json>
          created_at?: string
          description?: string | null
          id?: string
          project_type?: string | null
          public_artist_name?: string | null
          public_handle?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          visibility_mode?: string
        }
        Relationships: [
          {
            foreignKeyName: "auracles_artist_profile_id_fkey"
            columns: ["artist_profile_id"]
            isOneToOne: false
            referencedRelation: "artist_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auracles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auracles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      auralinks: {
        Row: {
          artist_name: string
          artist_profile_id: string | null
          created_at: string
          custom_links: NonNullable<Json>
          description: string | null
          featured_aura_id: string | null
          hide_badge: boolean
          id: string
          mode: string
          profile_image_url: string | null
          selected_aura_ids: NonNullable<Json>
          seo_description: string | null
          seo_title: string | null
          slug: string
          social_links: NonNullable<Json>
          social_preview_image: string | null
          streaming_links: NonNullable<Json>
          theme: NonNullable<Json>
          title: string
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          artist_name?: string
          artist_profile_id?: string | null
          created_at?: string
          custom_links?: NonNullable<Json>
          description?: string | null
          featured_aura_id?: string | null
          hide_badge?: boolean
          id?: string
          mode?: string
          profile_image_url?: string | null
          selected_aura_ids?: NonNullable<Json>
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          social_links?: NonNullable<Json>
          social_preview_image?: string | null
          streaming_links?: NonNullable<Json>
          theme?: NonNullable<Json>
          title: string
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          artist_name?: string
          artist_profile_id?: string | null
          created_at?: string
          custom_links?: NonNullable<Json>
          description?: string | null
          featured_aura_id?: string | null
          hide_badge?: boolean
          id?: string
          mode?: string
          profile_image_url?: string | null
          selected_aura_ids?: NonNullable<Json>
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          social_links?: NonNullable<Json>
          social_preview_image?: string | null
          streaming_links?: NonNullable<Json>
          theme?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      auras: {
        Row: {
          artist_profile_id: string | null
          audio_duration_seconds: number | null
          audio_file_name: string | null
          audio_mime_type: string | null
          audio_public_url: string | null
          audio_size_bytes: number | null
          audio_storage_path: string | null
          aura_description: string | null
          aura_name: string | null
          color_palette: Json | null
          created_at: string
          detected_key: string | null
          embed_url: string | null
          energy_level: number | null
          extra: NonNullable<Json>
          id: string
          insight: Json | null
          is_anonymous: boolean | null
          mood_tags: NonNullable<Json>
          palette_name: string | null
          pitch_center: string | null
          platform_name: string | null
          platform_url: string | null
          public_artist_name: string | null
          public_handle: string | null
          source_type: string | null
          status: string
          track_title: string
          updated_at: string
          user_id: string
          vibe_description: string | null
          visibility_mode: string
          visual_style: Json | null
        }
        ComputedFields: never
        Insert: {
          artist_profile_id?: string | null
          audio_duration_seconds?: number | null
          audio_file_name?: string | null
          audio_mime_type?: string | null
          audio_public_url?: string | null
          audio_size_bytes?: number | null
          audio_storage_path?: string | null
          aura_description?: string | null
          aura_name?: string | null
          color_palette?: Json | null
          created_at?: string
          detected_key?: string | null
          embed_url?: string | null
          energy_level?: number | null
          extra?: NonNullable<Json>
          id?: string
          insight?: Json | null
          is_anonymous?: never
          mood_tags?: NonNullable<Json>
          palette_name?: string | null
          pitch_center?: string | null
          platform_name?: string | null
          platform_url?: string | null
          public_artist_name?: string | null
          public_handle?: string | null
          source_type?: string | null
          status?: string
          track_title: string
          updated_at?: string
          user_id: string
          vibe_description?: string | null
          visibility_mode?: string
          visual_style?: Json | null
        }
        Update: {
          artist_profile_id?: string | null
          audio_duration_seconds?: number | null
          audio_file_name?: string | null
          audio_mime_type?: string | null
          audio_public_url?: string | null
          audio_size_bytes?: number | null
          audio_storage_path?: string | null
          aura_description?: string | null
          aura_name?: string | null
          color_palette?: Json | null
          created_at?: string
          detected_key?: string | null
          embed_url?: string | null
          energy_level?: number | null
          extra?: NonNullable<Json>
          id?: string
          insight?: Json | null
          is_anonymous?: never
          mood_tags?: NonNullable<Json>
          palette_name?: string | null
          pitch_center?: string | null
          platform_name?: string | null
          platform_url?: string | null
          public_artist_name?: string | null
          public_handle?: string | null
          source_type?: string | null
          status?: string
          track_title?: string
          updated_at?: string
          user_id?: string
          vibe_description?: string | null
          visibility_mode?: string
          visual_style?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "auras_artist_profile_id_fkey"
            columns: ["artist_profile_id"]
            isOneToOne: false
            referencedRelation: "artist_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auras_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auras_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
          id?: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      page_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          page_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          page_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          page_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_events_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "auralinks"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_checkout_attempts: {
        Row: {
          environment: string
          expires_at: string
          price_id: string | null
          transaction_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          environment: string
          expires_at: string
          price_id?: string | null
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          environment?: string
          expires_at?: string
          price_id?: string | null
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          environment: string
          event_id: string
          event_type: string
          occurred_at: string
          paid_end: string | null
          snapshot: Json | null
          subscription_id: string
        }
        ComputedFields: never
        Insert: {
          environment: string
          event_id: string
          event_type: string
          occurred_at: string
          paid_end?: string | null
          snapshot?: Json | null
          subscription_id: string
        }
        Update: {
          environment?: string
          event_id?: string
          event_type?: string
          occurred_at?: string
          paid_end?: string | null
          snapshot?: Json | null
          subscription_id?: string
        }
        Relationships: []
      }
      payment_notifications: {
        Row: {
          access_end: string | null
          artist_state: string
          environment: string
          id: string
          kind: string
          owner_state: string
          plan: string
          recovery_generation: number
          run_id: string | null
          subscription_id: string
          transition_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_end?: string | null
          artist_state?: string
          environment: string
          id?: string
          kind: string
          owner_state?: string
          plan: string
          recovery_generation?: number
          run_id?: string | null
          subscription_id: string
          transition_key: string
          user_id: string
        }
        Update: {
          access_end?: string | null
          artist_state?: string
          environment?: string
          id?: string
          kind?: string
          owner_state?: string
          plan?: string
          recovery_generation?: number
          run_id?: string | null
          subscription_id?: string
          transition_key?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          allow_anonymous: boolean
          auth_user_id: string
          avatar_url: string | null
          created_at: string
          default_visibility: string
          display_name: string | null
          id: string
          onboarded_at: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          allow_anonymous?: boolean
          auth_user_id: string
          avatar_url?: string | null
          created_at?: string
          default_visibility?: string
          display_name?: string | null
          id?: string
          onboarded_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          allow_anonymous?: boolean
          auth_user_id?: string
          avatar_url?: string | null
          created_at?: string
          default_visibility?: string
          display_name?: string | null
          id?: string
          onboarded_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          access_ended_at: string | null
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          last_event_at: string | null
          paddle_customer_id: string
          paddle_subscription_id: string
          paid_through_at: string | null
          price_id: string
          product_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_ended_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          last_event_at?: string | null
          paddle_customer_id: string
          paddle_subscription_id: string
          paid_through_at?: string | null
          price_id: string
          product_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_ended_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          last_event_at?: string | null
          paddle_customer_id?: string
          paddle_subscription_id?: string
          paid_through_at?: string | null
          price_id?: string
          product_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_profiles: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          display_name: string | null
          id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          username?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      apply_payment_event: { Args: { _event: Json }; Returns: Json }
      auralink_badge_hidden: { Args: { _page_id: string }; Returns: boolean }
      can_view_aura: { Args: { _aura_id: string }; Returns: boolean }
      claim_payment_notice: { Args: { _id: string }; Returns: number }
      consume_assistant_message: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      current_profile_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_follow_counts: { Args: { _profile_id: string }; Returns: Json }
      get_plan_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      get_public_profile_by_username: {
        Args: { _username: string }
        Returns: {
          avatar_url: string
          created_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      get_public_profiles: {
        Args: { _ids: string[] }
        Returns: {
          avatar_url: string
          created_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      get_shareable_auras: { Args: { _ids: string[] }; Returns: Json }
      insights_cutoff: { Args: Record<PropertyKey, never>; Returns: string }
      is_username_available: { Args: { _username: string }; Returns: boolean }
      plan_for_user: { Args: { _auth_user_id: string }; Returns: string }
      plan_limit: { Args: { _key: string; _plan: string }; Returns: number }
      reserve_payment_checkout:
        | { Args: { _env: string; _user: string }; Returns: string }
        | {
            Args: { _env: string; _price: string; _user: string }
            Returns: string
          }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
