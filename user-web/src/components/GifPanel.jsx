import { useContext } from 'react'
import { Grid, SearchBar, SearchContext, SearchContextManager } from '@giphy/react-components'

// Giao diện tìm GIF của SDK chính thức GIPHY: ô tìm kiếm, GIF thịnh hành khi chưa gõ gì, cuộn để tải thêm.
// Tách khỏi GifPicker để chỉ tải thư viện khi người dùng mở bảng.
function Results({ onPick }) {
  const { fetchGifs, searchKey } = useContext(SearchContext)
  return (
    <>
      <SearchBar placeholder="Tìm GIF" autoFocus />
      <div className="gif-grid">
        <Grid key={searchKey} width={296} columns={2} gutter={6} fetchGifs={fetchGifs} noLink hideAttribution
          noResultsMessage={<p className="muted small">Không tìm thấy GIF</p>}
          onGifClick={(gif, e) => {
            e.preventDefault()
            // downsized: bản nhẹ (≤ 2 MB) giữ nguyên tỉ lệ, đủ nét khi xem trong bình luận
            onPick({ type: 'IMAGE', url: (gif.images.downsized ?? gif.images.original).url })
          }} />
      </div>
      <p className="gif-credit muted small">Powered by GIPHY</p>
    </>
  )
}

export default function GifPanel({ apiKey, dark, onPick }) {
  return (
    <SearchContextManager apiKey={apiKey} options={{ rating: 'pg', lang: 'vi' }} shouldFetchChannels={false}
      theme={{ darkMode: dark, searchbarHeight: 38 }}>
      <Results onPick={onPick} />
    </SearchContextManager>
  )
}
