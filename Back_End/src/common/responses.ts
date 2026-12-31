export interface ApiResponse<T> {
  success: true;
  data: T;
  message: string;
}

export const ok = <T>(data: T, message = 'Operation completed successfully'): ApiResponse<T> => ({
  success: true,
  data,
  message,
});
