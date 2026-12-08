alter table public.reading_preview_drafts
  add column card_texts text[],
  drop constraint reading_preview_drafts_card_count_check,
  add constraint reading_preview_drafts_card_count_check check (card_count between 1 and 15),
  add constraint reading_preview_drafts_card_texts_check check (
    card_texts is null or (
      array_ndims(card_texts)=1 and array_lower(card_texts,1)=1
      and cardinality(card_texts)=card_count
      and array_position(card_texts,null::text) is null
      and char_length(array_to_string(card_texts,''))<=450000
      and card_texts[1]=card_text
    )
  );
create index reading_preview_drafts_owner_count_latest_idx on public.reading_preview_drafts(owner_id,card_count,id desc);
comment on column public.reading_preview_drafts.card_texts is 'Textos da simulacao por posicao. NULL identifica rascunhos legados que armazenavam somente a primeira carta.';
