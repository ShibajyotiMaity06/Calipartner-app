-- Preserve existing posts and moderation records while Feed is paused.
revoke execute on function public.list_feed_posts(timestamptz,uuid,uuid,boolean),public.get_feed_post(uuid),public.get_feed_profile(uuid),
  public.get_feed_preferences(),public.accept_feed_rules(),public.reserve_feed_post(uuid,text,text,text,text,boolean),
  public.set_feed_like(uuid,boolean),public.list_feed_comments(uuid,timestamptz,uuid),public.delete_feed_comment(uuid),
  public.report_feed_content(uuid,uuid,uuid,text),public.feed_share_targets(uuid),public.share_feed_post(uuid,uuid,uuid,boolean)
  from authenticated;

revoke execute on function public.publish_feed_post(uuid,uuid),public.feed_media_for_viewer(uuid,uuid),
 public.feed_comment_status(uuid,uuid,uuid,text), public.add_feed_comment(uuid,uuid,uuid,text),
 public.feed_compare_inputs(uuid,uuid), public.check_feed_moderation_limit(uuid,boolean)
 from service_role;
