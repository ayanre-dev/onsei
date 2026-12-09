// A site listing opened from an item: a circle, a voice actor or a tag. Same grid as Browse;
// opening it is one page request (cached like any page), more pages only on scroll.

import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { ListingView, useListing } from '../src/components/Listing';
import { homeUrl, isCatalogPage } from '../src/store/catalog';
import { c } from '../src/theme';

export default function ListScreen() {
  const { url, title } = useLocalSearchParams<{ url: string; title?: string }>();
  const state = useListing(() => url || homeUrl());
  const { load, abort } = state;

  useEffect(() => {
    // Only the site's own pages (the parser already keeps links on the site).
    if (url && isCatalogPage(url)) void load(url, 'replace');
    return abort;
  }, [url, load, abort]);

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: title ?? '' }} />
      <View style={{ height: 8 }} />
      <ListingView state={state} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
});
