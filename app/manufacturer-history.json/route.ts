import manufacturerHistory from '../../source-data/manufacturers.json';

export function GET() {
  return Response.json(manufacturerHistory);
}
