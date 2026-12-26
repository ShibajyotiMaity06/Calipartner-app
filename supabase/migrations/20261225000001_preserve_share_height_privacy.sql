-- Preserve optional share_height across all privacy RPCs and defaults.
-- Previously sanitize_privacy_settings() rebuilt privacy_settings without share_height,
-- so set_privacy() silently dropped share_height whenever Settings -> Privacy -> Visibility
-- per Squad saved changes.

create or replace function public.default_privacy_settings()
returns jsonb
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select (public.legacy_privacy_defaults() - array['share_focus_status','share_focus_label','focus_status','focus_label'])
    || jsonb_build_object('share_height', false);
$$;

create or replace function public.sanitize_privacy_settings(p_settings jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select (public.legacy_privacy_sanitize(p_settings) - array['share_focus_status','share_focus_label','focus_status','focus_label'])
    || jsonb_build_object(
      'share_height',
      case
        when p_settings is not null and jsonb_typeof(p_settings->'share_height') = 'boolean'
          then (p_settings->>'share_height')::boolean
        else false
      end
    );
$$;

create or replace function public.set_squad_visibility(
  p_room_id uuid,
  p_share_weight boolean,
  p_share_height boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.assert_squad_access(p_room_id);
  if p_share_weight is null or p_share_height is null then
    raise exception 'INVALID_INPUT';
  end if;
  update public.room_members
  set privacy_settings = coalesce(privacy_settings, '{}'::jsonb)
        || jsonb_build_object('share_weight_number', p_share_weight, 'share_height', p_share_height),
      updated_at = now()
  where room_id = p_room_id
    and user_id = auth.uid();
  return public.get_squad_visibility(p_room_id);
end;
$$;

revoke all on function public.set_squad_visibility(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_squad_visibility(uuid, boolean, boolean) to authenticated;
