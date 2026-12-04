import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { LoginComponent } from './login/login.component';

/**
 * Groups the login and registration screens and their shared dependencies.
 */
@NgModule({
  declarations: [LoginComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([{ path: '', component: LoginComponent }]),
  ],
})
export class AuthModule {}
