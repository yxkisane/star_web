export interface Friend { uid: string; name?: string|null; email: string; remark?: string; avatar?: string|null; qq?: string|null; folder_key?: string|null }
export interface PrivateMessage { id: number; content: string; sender_id: number; sender_uid?: string|null }
export interface Group { id: number; name: string; owner_id: number; avatar?: string|null; code?: string|null; member_count?: number }
export interface GroupMember { user_id: number; uid?: string; name?: string|null; email?: string|null; nickname?: string|null; role: 'owner'|'member' }
export interface GroupMessage { id: number; content: string; sender_id: number; sender_uid?: string|null }
