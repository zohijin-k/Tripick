import { Star } from 'lucide-react';

function StarRow({ rating, size = 14 }) {
  return (
    <span className="star-row" role="img" aria-label={`별점 5점 만점에 ${rating}점`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          strokeWidth={1.8}
          className={i <= rating ? 'star-icon star-icon--filled' : 'star-icon'}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export default StarRow;
