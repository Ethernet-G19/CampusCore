package com.campuscore.backend.config;

import com.campuscore.backend.security.JwtAuthenticationFilter;
import org.springframework.http.HttpMethod;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthFilter;
    private final UserDetailsService userDetailsService;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthFilter,
                          UserDetailsService userDetailsService) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.userDetailsService = userDetailsService;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, exception) -> response.sendError(401))
                        .accessDeniedHandler((request, response, exception) -> response.sendError(403)))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/v1/auth/**", "/api/v1/magic-links/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/facilities").hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/facilities/*").hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/bookings/pending").hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/bookings/*/approve", "/api/v1/bookings/*/reject")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP")
                        .requestMatchers(HttpMethod.GET, "/api/v1/facilities", "/api/v1/facilities/*/availability", "/api/v1/bookings/me")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP", "SUB_REP", "STUDENT")
                        .requestMatchers(HttpMethod.POST, "/api/v1/bookings")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP", "SUB_REP", "STUDENT")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/bookings/*/cancel")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP", "SUB_REP", "STUDENT")
                        .requestMatchers("/api/v1/facilities", "/api/v1/facilities/**", "/api/v1/bookings", "/api/v1/bookings/**").denyAll()
                        // Reps may reach the service; NoticeService decides per audience
                        // (reps: BATCH/DEGREE_BATCH only, admins: GENERAL/FACULTY only).
                        .requestMatchers(HttpMethod.POST, "/api/v1/notices")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP", "SUB_REP")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/notices/**")
                                .hasAnyRole("MAIN_REP", "SUB_REP")
                        .requestMatchers("/api/v1/admin/appoint-faculty-admin").hasRole("SYSTEM_ADMIN")
                        .requestMatchers("/api/v1/admin/**").hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN", "MAIN_REP")
                        .requestMatchers(HttpMethod.GET, "/api/v1/faculties", "/api/v1/faculties/**",
                                "/api/v1/degrees", "/api/v1/degrees/**", "/api/v1/batches", "/api/v1/batches/**").authenticated()
                        .requestMatchers("/api/v1/faculties", "/api/v1/faculties/**",
                                "/api/v1/degrees", "/api/v1/degrees/**").hasRole("SYSTEM_ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/batches", "/api/v1/batches/**")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/batches", "/api/v1/batches/**")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/batches", "/api/v1/batches/**")
                                .hasAnyRole("SYSTEM_ADMIN", "FACULTY_ADMIN")
                        .anyRequest().authenticated()
                )
                .authenticationProvider(authenticationProvider())
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public AuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider authProvider = new DaoAuthenticationProvider(userDetailsService);
        authProvider.setPasswordEncoder(passwordEncoder());
        return authProvider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
