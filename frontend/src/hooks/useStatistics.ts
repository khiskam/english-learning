import { useQuery } from "@tanstack/react-query";
import { getActivity, getStatistics } from "../api/statistics";

export function useStatistics(days = 30) {
  return {
    summary: useQuery({ queryKey: ["statistics"], queryFn: getStatistics }),
    activity: useQuery({
      queryKey: ["statistics", "activity", days],
      queryFn: () => getActivity(days),
    }),
  };
}
